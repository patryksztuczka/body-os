import type { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { DateTime, Option } from "effect";

type ChartSize = {
  readonly width: number;
  readonly height: number;
  readonly inset: number;
};

type ChartPoint = { readonly x: number; readonly y: number };

export type WeightTrendGeometry = {
  readonly trendPath: string;
  readonly weighIns: ReadonlyArray<ChartPoint>;
  readonly lowestKg: number;
  readonly highestKg: number;
};

const MIN_SPAN_KG = 1;

const coordinate = (value: number) => Number(value.toFixed(1));

export const weightTrendGeometry = (
  points: ReadonlyArray<WeightTrendPoint>,
  { width, height, inset }: ChartSize,
): Option.Option<WeightTrendGeometry> => {
  if (points.length < 2) return Option.none();

  const times = points.map((point) => DateTime.toEpochMillis(point.weighIn.takenAt));
  const kilograms = points.flatMap((point) => [point.weighIn.weightKg, point.trendKg]);
  const firstTime = Math.min(...times);
  const timeSpan = Math.max(Math.max(...times) - firstTime, 1);
  const lowest = Math.min(...kilograms);
  const highest = Math.max(...kilograms);
  const padding = Math.max(MIN_SPAN_KG - (highest - lowest), 0) / 2;
  const bottomKg = lowest - padding;
  const kgSpan = highest + padding - bottomKg;

  const at = (time: number, kg: number): ChartPoint => ({
    x: coordinate(inset + ((time - firstTime) / timeSpan) * (width - 2 * inset)),
    y: coordinate(height - inset - ((kg - bottomKg) / kgSpan) * (height - 2 * inset)),
  });

  const trend = points.map((point, index) => at(times[index] ?? firstTime, point.trendKg));

  return Option.some({
    trendPath: trend
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`)
      .join(" "),
    weighIns: points.map((point, index) => at(times[index] ?? firstTime, point.weighIn.weightKg)),
    lowestKg: lowest,
    highestKg: highest,
  });
};
