import { useId, useMemo, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { palette } from "../ui/palette.ts";
import { areaUnderPath, monotoneCubicPath, niceGridTicks } from "./spline.ts";
import type { ChartPoint } from "./spline.ts";

const DEFAULT_WIDTH = 370;

const GUTTER_RIGHT = 74;

const GRID_RIGHT_INSET = 50;

const LEFT_INSET = 34;

const TOP_PAD = 12;

const BOTTOM_PAD = 14;

const MIN_STEM_PX = 3.4;

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
});

export type AreaTrendPoint = {
  readonly t: number;
  readonly value: number;
  readonly rawValue?: number;
};

export type AreaTrendTick = {
  readonly t: number;
  readonly label: string;
  readonly emphasized?: boolean;
};

type AreaTrendChartProps = {
  readonly points: ReadonlyArray<AreaTrendPoint>;
  readonly ticks: ReadonlyArray<AreaTrendTick>;
  readonly svgHeight: number;
  readonly startAtLeftEdge?: boolean;
  readonly showStems?: boolean;
  readonly showDots?: boolean;
  readonly fadeLeftEdge?: boolean;
  readonly selectedIndex?: number;
  readonly onSelectIndex?: (index: number) => void;
  readonly formatTick: (value: number) => string;
  readonly accessibilityLabel: string;
  readonly testID?: string;
};

const nearestIndex = (points: ReadonlyArray<ChartPoint>, x: number) => {
  let nearest = -1;
  let distance = Number.POSITIVE_INFINITY;

  for (const [index, point] of points.entries()) {
    if (Math.abs(point.x - x) < distance) {
      nearest = index;
      distance = Math.abs(point.x - x);
    }
  }

  return nearest;
};

export const AreaTrendChart = ({
  points,
  ticks,
  svgHeight,
  startAtLeftEdge = false,
  showStems = false,
  showDots = false,
  fadeLeftEdge = false,
  selectedIndex,
  onSelectIndex,
  formatTick,
  accessibilityLabel,
  testID,
}: AreaTrendChartProps) => {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const rawId = useId();
  const safeId = rawId.replaceAll(/[^a-zA-Z0-9_-]/g, "");
  const areaGradientId = `area-grad-${safeId}`;
  const fadeGradientId = `fade-grad-${safeId}`;

  const plotLeft = startAtLeftEdge ? 0 : LEFT_INSET;
  const plotRight = Math.max(plotLeft + 40, width - GUTTER_RIGHT);
  const gridRight = Math.max(plotRight, width - GRID_RIGHT_INSET);

  const { minT, maxT, gridTicks, yOfValue, xOfT } = useMemo(() => {
    const ts = points.map((point) => point.t);
    const minTime = ts.length > 0 ? Math.min(...ts) : 0;
    const maxTime = ts.length > 0 ? Math.max(...ts) : 1;
    const timeSpan = maxTime > minTime ? maxTime - minTime : 1;

    const allValues: Array<number> = [];

    for (const point of points) {
      allValues.push(point.value);

      if (showStems && point.rawValue !== undefined) allValues.push(point.rawValue);
    }

    const rawMin = allValues.length > 0 ? Math.min(...allValues) : 0;
    const rawMax = allValues.length > 0 ? Math.max(...allValues) : 1;
    const computedTicks = niceGridTicks(rawMin, rawMax, 4);
    const low = computedTicks[0] ?? rawMin;
    const high = computedTicks.at(-1) ?? rawMax;
    const span = high > low ? high - low : 1;
    const drawableHeight = svgHeight - TOP_PAD - BOTTOM_PAD;

    return {
      minT: minTime,
      maxT: maxTime,
      gridTicks: computedTicks,
      yOfValue: (value: number) => TOP_PAD + drawableHeight * (1 - (value - low) / span),
      xOfT: (t: number) => plotLeft + ((t - minTime) / timeSpan) * (plotRight - plotLeft),
    };
  }, [points, showStems, svgHeight, plotLeft, plotRight]);

  const mappedPoints: ReadonlyArray<ChartPoint> = useMemo(
    () => points.map((point) => ({ x: xOfT(point.t), y: yOfValue(point.value) })),
    [points, xOfT, yOfValue],
  );

  const linePath = useMemo(() => monotoneCubicPath(mappedPoints), [mappedPoints]);
  const areaPath = useMemo(() => areaUnderPath(mappedPoints, svgHeight), [mappedPoints, svgHeight]);

  const stems = useMemo(() => {
    if (!showStems) return [];

    return points.flatMap((point) => {
      if (point.rawValue === undefined) return [];

      const x = xOfT(point.t);
      const trendY = yOfValue(point.value);
      const rawY = yOfValue(point.rawValue);

      if (Math.abs(rawY - trendY) < MIN_STEM_PX) return [];

      return [{ x, y1: trendY, y2: rawY }];
    });
  }, [points, showStems, xOfT, yOfValue]);

  const markedIndex = selectedIndex ?? mappedPoints.length - 1;
  const marked = mappedPoints[markedIndex];

  const touch = useMemo(() => {
    if (onSelectIndex === undefined) return undefined;

    const select = (x: number) => {
      const index = nearestIndex(mappedPoints, x);

      if (index !== -1) onSelectIndex(index);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: ({ nativeEvent }) => select(nativeEvent.locationX),
      onPanResponderMove: ({ nativeEvent }) => select(nativeEvent.locationX),
    });
  }, [mappedPoints, onSelectIndex]);

  const onLayout = (event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);

    if (measured > 0 && measured !== width) setWidth(measured);
  };

  return (
    <View
      {...touch?.panHandlers}
      style={{ height: svgHeight + 24 }}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <Svg width={width} height={svgHeight}>
        <Defs>
          <LinearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#8598D9" stopOpacity={0.28} />
            <Stop offset="1" stopColor="#C3BAE9" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id={fadeGradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={palette.surfaceCard} stopOpacity={1} />
            <Stop offset="1" stopColor={palette.surfaceCard} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {areaPath === "" ? undefined : <Path d={areaPath} fill={`url(#${areaGradientId})`} />}

        {fadeLeftEdge ? (
          <Rect
            x={plotLeft - 1}
            y={0}
            width={Math.min(79, (plotRight - plotLeft) * 0.3)}
            height={svgHeight}
            fill={`url(#${fadeGradientId})`}
          />
        ) : undefined}

        {gridTicks.map((tick) => {
          const y = Math.round(yOfValue(tick)) + 0.5;

          return (
            <Line
              key={`grid-${String(tick)}`}
              x1={0}
              y1={y}
              x2={gridRight}
              y2={y}
              stroke={palette.inkPrimary}
              strokeOpacity={0.07}
              strokeWidth={1}
            />
          );
        })}

        {stems.map((stem, index) => (
          <Line
            key={`stem-${String(index)}`}
            x1={stem.x}
            y1={stem.y1}
            x2={stem.x}
            y2={stem.y2}
            stroke={palette.tintPrimary}
            strokeOpacity={0.26}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ))}

        {linePath === "" ? undefined : (
          <Path
            d={linePath}
            stroke={palette.tintPrimary}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        )}

        {showDots
          ? mappedPoints.map((point, index) =>
              index === markedIndex ? undefined : (
                <Circle
                  key={`dot-${String(index)}`}
                  cx={point.x}
                  cy={point.y}
                  r={3.25}
                  fill={palette.surfaceCard}
                  stroke={palette.tintPrimary}
                  strokeWidth={1.75}
                />
              ),
            )
          : undefined}

        {marked === undefined ? undefined : (
          <>
            <Circle
              cx={marked.x}
              cy={marked.y}
              r={11}
              fill={palette.tintPrimary}
              fillOpacity={0.14}
            />
            <Circle
              cx={marked.x}
              cy={marked.y}
              r={5.25}
              fill={palette.surfaceCard}
              stroke={palette.tintPrimary}
              strokeWidth={2.5}
            />
          </>
        )}
      </Svg>

      {gridTicks.map((tick) => {
        const y = yOfValue(tick);

        return (
          <View
            key={`ylabel-${String(tick)}`}
            pointerEvents="none"
            style={{
              position: "absolute",
              right: 20,
              top: y - 8,
              width: 48,
              alignItems: "flex-end",
            }}
          >
            <Text
              className="font-sans text-[12px] leading-4 text-ink-secondary"
              style={styles.numeric}
            >
              {formatTick(tick)}
            </Text>
          </View>
        );
      })}

      <View pointerEvents="none" style={{ position: "relative", height: 24 }}>
        {ticks.map((tick) => {
          const rawCenter = xOfT(Math.max(minT, Math.min(maxT, tick.t)));
          const centerX = Math.max(LEFT_INSET, Math.min(plotRight, rawCenter));

          return (
            <View
              key={`${String(tick.t)}-${tick.label}`}
              style={{
                position: "absolute",
                top: 6,
                left: centerX - 24,
                width: 48,
                alignItems: "center",
              }}
            >
              <Text
                className={
                  tick.emphasized === true
                    ? "font-sans-medium text-[12px] leading-4 text-ink-primary"
                    : "font-sans text-[12px] leading-4 text-ink-secondary"
                }
                style={styles.numeric}
                numberOfLines={1}
              >
                {tick.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};
