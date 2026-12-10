export type ChartPoint = {
  readonly x: number;
  readonly y: number;
};

export type UnfavorableDirection = "low" | "high" | "both" | "none";

export type BandBounds = {
  readonly low: number;
  readonly high: number;
};

export type CubicSegment = {
  readonly p0: ChartPoint;
  readonly c1: ChartPoint;
  readonly c2: ChartPoint;
  readonly p1: ChartPoint;
};

export type StyledPath = {
  readonly d: string;
  readonly tone: "accent" | "amber";
  readonly dimmed: boolean;
};

export type BridgeSegment = {
  readonly from: ChartPoint;
  readonly to: ChartPoint;
  readonly dimmed: boolean;
};

export type SeriesSample = {
  readonly x: number;
  readonly value: number | null;
  readonly band: BandBounds | null;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

const fmt = (value: number) => String(round1(value));

export const isUnfavorable = (
  value: number,
  band: BandBounds | null,
  direction: UnfavorableDirection,
): boolean => {
  if (band === null || direction === "none") return false;

  if (direction === "low") return value < band.low;

  if (direction === "high") return value > band.high;

  return value < band.low || value > band.high;
};

export const monotoneCubicSegments = (
  points: ReadonlyArray<ChartPoint>,
): ReadonlyArray<CubicSegment> => {
  const count = points.length;

  if (count < 2) return [];

  const dx: Array<number> = [];
  const slopes: Array<number> = [];

  for (let i = 0; i < count - 1; i += 1) {
    const current = points[i];
    const next = points[i + 1];

    if (current === undefined || next === undefined) continue;

    const deltaX = next.x - current.x;

    dx.push(deltaX);
    slopes.push(deltaX === 0 ? 0 : (next.y - current.y) / deltaX);
  }

  const tangents: Array<number> = new Array<number>(count).fill(0);

  tangents[0] = slopes[0] ?? 0;
  tangents[count - 1] = slopes[count - 2] ?? 0;

  for (let i = 1; i < count - 1; i += 1) {
    const prev = slopes[i - 1] ?? 0;
    const next = slopes[i] ?? 0;

    if (prev === 0 || next === 0 || (prev < 0 && next > 0) || (prev > 0 && next < 0)) {
      tangents[i] = 0;
    } else {
      const h0 = dx[i - 1] ?? 1;
      const h1 = dx[i] ?? 1;
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;

      tangents[i] = (w1 + w2) / (w1 / prev + w2 / next);
    }
  }

  const segments: Array<CubicSegment> = [];

  for (let i = 0; i < count - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = dx[i] ?? 0;

    if (p0 === undefined || p1 === undefined) continue;

    const m0 = tangents[i] ?? 0;
    const m1 = tangents[i + 1] ?? 0;

    segments.push({
      p0,
      c1: { x: p0.x + h / 3, y: p0.y + (m0 * h) / 3 },
      c2: { x: p1.x - h / 3, y: p1.y - (m1 * h) / 3 },
      p1,
    });
  }

  return segments;
};

export const monotoneCubicPath = (points: ReadonlyArray<ChartPoint>): string => {
  const first = points[0];

  if (first === undefined) return "";

  const segments = monotoneCubicSegments(points);

  if (segments.length === 0) return `M ${fmt(first.x)} ${fmt(first.y)}`;

  const parts = [`M ${fmt(first.x)} ${fmt(first.y)}`];

  for (const segment of segments) {
    parts.push(
      `C ${fmt(segment.c1.x)} ${fmt(segment.c1.y)}, ${fmt(segment.c2.x)} ${fmt(segment.c2.y)}, ${fmt(segment.p1.x)} ${fmt(segment.p1.y)}`,
    );
  }

  return parts.join(" ");
};

const evalCubic = (segment: CubicSegment, t: number): ChartPoint => {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x:
      u3 * segment.p0.x + 3 * u2 * t * segment.c1.x + 3 * u * t2 * segment.c2.x + t3 * segment.p1.x,
    y:
      u3 * segment.p0.y + 3 * u2 * t * segment.c1.y + 3 * u * t2 * segment.c2.y + t3 * segment.p1.y,
  };
};

const polylinePath = (points: ReadonlyArray<ChartPoint>): string => {
  const first = points[0];

  if (first === undefined || points.length < 2) return "";

  const parts = [`M ${fmt(first.x)} ${fmt(first.y)}`];

  for (let i = 1; i < points.length; i += 1) {
    const point = points[i];

    if (point !== undefined) parts.push(`L ${fmt(point.x)} ${fmt(point.y)}`);
  }

  return parts.join(" ");
};

const interpolateBand = (
  left: BandBounds | null,
  right: BandBounds | null,
  t: number,
): BandBounds | null => {
  if (left === null && right === null) return null;

  const a = left ?? right;
  const b = right ?? left;

  if (a === null || b === null) return null;

  return {
    low: a.low + (b.low - a.low) * t,
    high: a.high + (b.high - a.high) * t,
  };
};

const SAMPLES_PER_SEGMENT = 10;

export type SplitSeriesResult = {
  readonly paths: ReadonlyArray<StyledPath>;
  readonly bridges: ReadonlyArray<BridgeSegment>;
};

export const splitSeriesByBand = (
  samples: ReadonlyArray<SeriesSample>,
  yOfValue: (value: number) => number,
  valueOfY: (y: number) => number,
  direction: UnfavorableDirection,
  scrubX?: number,
): SplitSeriesResult => {
  const runs: Array<Array<{ readonly point: ChartPoint; readonly band: BandBounds | null }>> = [];
  const bridges: Array<BridgeSegment> = [];
  let currentRun: Array<{ readonly point: ChartPoint; readonly band: BandBounds | null }> = [];
  let lastMeasuredPoint: ChartPoint | undefined;
  let hadGap = false;

  for (const sample of samples) {
    if (sample.value === null) {
      if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }

      if (lastMeasuredPoint !== undefined) hadGap = true;

      continue;
    }

    const point: ChartPoint = { x: sample.x, y: yOfValue(sample.value) };

    if (hadGap && lastMeasuredPoint !== undefined) {
      const midX = (lastMeasuredPoint.x + point.x) / 2;

      bridges.push({
        from: lastMeasuredPoint,
        to: point,
        dimmed: scrubX !== undefined && midX > scrubX,
      });
      hadGap = false;
    }

    currentRun.push({ point, band: sample.band });
    lastMeasuredPoint = point;
  }

  if (currentRun.length > 0) runs.push(currentRun);

  const styledPaths: Array<StyledPath> = [];

  for (const run of runs) {
    if (run.length < 2) continue;

    const segments = monotoneCubicSegments(run.map((entry) => entry.point));
    let activeTone: "accent" | "amber" | undefined;
    let activeDimmed: boolean | undefined;
    let activePoints: Array<ChartPoint> = [];

    const flush = () => {
      if (activeTone !== undefined && activeDimmed !== undefined && activePoints.length >= 2) {
        styledPaths.push({
          d: polylinePath(activePoints),
          tone: activeTone,
          dimmed: activeDimmed,
        });
      }

      activePoints = [];
    };

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      const leftEntry = run[index];
      const rightEntry = run[index + 1];

      if (segment === undefined || leftEntry === undefined || rightEntry === undefined) continue;

      let prevPoint = evalCubic(segment, 0);

      for (let step = 1; step <= SAMPLES_PER_SEGMENT; step += 1) {
        const tMid = (step - 0.5) / SAMPLES_PER_SEGMENT;
        const tEnd = step / SAMPLES_PER_SEGMENT;
        const nextPoint = evalCubic(segment, tEnd);
        const midPoint = evalCubic(segment, tMid);
        const band = interpolateBand(leftEntry.band, rightEntry.band, tMid);

        const tone: "accent" | "amber" = isUnfavorable(valueOfY(midPoint.y), band, direction)
          ? "amber"
          : "accent";

        const dimmed = scrubX !== undefined && midPoint.x > scrubX;

        if (tone !== activeTone || dimmed !== activeDimmed) {
          if (activePoints.length >= 2) flush();

          activeTone = tone;
          activeDimmed = dimmed;
          activePoints = [prevPoint, nextPoint];
        } else {
          if (activePoints.length === 0) activePoints.push(prevPoint);

          activePoints.push(nextPoint);
        }

        prevPoint = nextPoint;
      }
    }

    flush();
  }

  return { paths: styledPaths, bridges };
};

export const rollingBandPath = (
  samples: ReadonlyArray<{ readonly x: number; readonly topY: number; readonly bottomY: number }>,
  extendLeftTo: number,
  extendRightTo: number,
): string => {
  if (samples.length === 0) return "";

  const first = samples[0];
  const last = samples.at(-1);

  if (first === undefined || last === undefined) return "";

  const topPoints: Array<ChartPoint> = [];
  const bottomPoints: Array<ChartPoint> = [];

  if (first.x > extendLeftTo) {
    topPoints.push({ x: extendLeftTo, y: first.topY });
    bottomPoints.push({ x: extendLeftTo, y: first.bottomY });
  }

  for (const sample of samples) {
    topPoints.push({ x: sample.x, y: sample.topY });
    bottomPoints.push({ x: sample.x, y: sample.bottomY });
  }

  if (last.x < extendRightTo) {
    topPoints.push({ x: extendRightTo, y: last.topY });
    bottomPoints.push({ x: extendRightTo, y: last.bottomY });
  }

  const topPath = monotoneCubicPath(topPoints);
  const reversedBottom = [...bottomPoints].reverse();
  const bottomSegments = monotoneCubicSegments(reversedBottom);
  const bottomStart = reversedBottom[0];

  if (bottomStart === undefined) return "";

  const parts = [topPath, `L ${fmt(bottomStart.x)} ${fmt(bottomStart.y)}`];

  for (const segment of bottomSegments) {
    parts.push(
      `C ${fmt(segment.c1.x)} ${fmt(segment.c1.y)}, ${fmt(segment.c2.x)} ${fmt(segment.c2.y)}, ${fmt(segment.p1.x)} ${fmt(segment.p1.y)}`,
    );
  }

  parts.push("Z");

  return parts.join(" ");
};

export const areaUnderPath = (points: ReadonlyArray<ChartPoint>, baselineY: number): string => {
  const first = points[0];
  const last = points.at(-1);

  if (first === undefined || last === undefined || points.length < 2) return "";

  return `${monotoneCubicPath(points)} L ${fmt(last.x)} ${fmt(baselineY)} L ${fmt(first.x)} ${fmt(baselineY)} Z`;
};

const NICE_STEPS = [0.5, 1, 2, 5, 10, 20, 50] as const;

export const niceGridTicks = (min: number, max: number, targetCount = 3): ReadonlyArray<number> => {
  const span = Math.max(max - min, 0.5);
  const roughStep = span / Math.max(1, targetCount - 1);
  const step = NICE_STEPS.find((candidate) => candidate >= roughStep) ?? Math.ceil(roughStep);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: Array<number> = [];

  for (let value = start; value <= end + step * 0.001; value += step) {
    ticks.push(Math.round(value * 100) / 100);
  }

  if (ticks.length < 2) {
    return [start, start + step];
  }

  return ticks;
};
