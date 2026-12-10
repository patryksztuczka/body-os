import { useId, useMemo, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";

import { palette } from "../ui/palette.ts";
import { isUnfavorable, rollingBandPath, splitSeriesByBand } from "./spline.ts";
import type { BandBounds, UnfavorableDirection } from "./spline.ts";

const SVG_HEIGHT = 180;

const TOTAL_HEIGHT = 204;

const DEFAULT_WIDTH = 370;

const GUTTER_RIGHT = 74;

const LEFT_INSET = 36;

const TOP_PAD = 28;

const BOTTOM_PAD = 18;

const PILL_MIN_WIDTH = 84;

const PILL_HEIGHT = 26;

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
});

export type TimelinePoint = {
  readonly key: string;
  readonly value: number | null;
  readonly band: BandBounds | null;
  readonly scrubLabel: string;
};

export type TimelineTick = {
  readonly index: number;
  readonly label: string;
  readonly emphasized?: boolean;
};

type MetricTimelineChartProps = {
  readonly points: ReadonlyArray<TimelinePoint>;
  readonly ticks: ReadonlyArray<TimelineTick>;
  readonly direction: UnfavorableDirection;
  readonly normEdgeLabels: {
    readonly high: string;
    readonly low: string;
    readonly label: string;
  } | null;
  readonly scrubIndex: number | null;
  readonly onScrubIndex: (index: number | null) => void;
  readonly accessibilityLabel: string;
  readonly testID?: string;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const MetricTimelineChart = ({
  points,
  ticks,
  direction,
  normEdgeLabels,
  scrubIndex,
  onScrubIndex,
  accessibilityLabel,
  testID,
}: MetricTimelineChartProps) => {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const rawId = useId();
  const gradientId = `timeline-band-${rawId.replaceAll(/[^a-zA-Z0-9_-]/g, "")}`;

  const plotRight = Math.max(LEFT_INSET + 40, width - GUTTER_RIGHT);
  const count = Math.max(points.length, 2);
  const step = (plotRight - LEFT_INSET) / (count - 1);
  const xOfIndex = (index: number) => LEFT_INSET + index * step;

  const { yOfValue, valueOfY } = useMemo(() => {
    const allValues: Array<number> = [];

    for (const point of points) {
      if (point.value !== null) allValues.push(point.value);

      if (point.band !== null) {
        allValues.push(point.band.low, point.band.high);
      }
    }

    const rawMin = allValues.length > 0 ? Math.min(...allValues) : 0;
    const rawMax = allValues.length > 0 ? Math.max(...allValues) : 1;
    const rawSpan = rawMax > rawMin ? rawMax - rawMin : 1;
    const pad = rawSpan * 0.14;
    const min = rawMin - pad;
    const max = rawMax + pad;
    const span = max - min;
    const drawableHeight = SVG_HEIGHT - TOP_PAD - BOTTOM_PAD;

    return {
      yOfValue: (value: number) => TOP_PAD + drawableHeight * (1 - (value - min) / span),
      valueOfY: (y: number) => min + (1 - (y - TOP_PAD) / drawableHeight) * span,
    };
  }, [points]);

  const scrubPoint = scrubIndex !== null ? points[scrubIndex] : undefined;
  const scrubX = scrubIndex !== null ? xOfIndex(scrubIndex) : undefined;

  const samples = useMemo(
    () =>
      points.map((point, index) => ({
        x: LEFT_INSET + index * step,
        value: point.value,
        band: point.band,
      })),
    [points, step],
  );

  const { paths, bridges } = useMemo(
    () => splitSeriesByBand(samples, yOfValue, valueOfY, direction, scrubX),
    [samples, yOfValue, valueOfY, direction, scrubX],
  );

  const bandPath = useMemo(() => {
    const bandSamples: Array<{
      readonly x: number;
      readonly topY: number;
      readonly bottomY: number;
    }> = [];

    const stride = Math.max(1, Math.round(points.length / 8));

    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];

      if (point?.band === null || point === undefined) continue;

      if (i % stride === 0 || i === points.length - 1) {
        bandSamples.push({
          x: LEFT_INSET + i * step,
          topY: yOfValue(point.band.high),
          bottomY: yOfValue(point.band.low),
        });
      }
    }

    return rollingBandPath(bandSamples, 0, width);
  }, [points, step, width, yOfValue]);

  const lastBand = (() => {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const band = points[i]?.band;

      if (band !== undefined && band !== null) return band;
    }

    return null;
  })();

  const lastMeasuredIndex = (() => {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      if (points[i]?.value !== null && points[i]?.value !== undefined) return i;
    }

    return -1;
  })();

  const lastPoint = lastMeasuredIndex >= 0 ? points[lastMeasuredIndex] : undefined;
  const lastX = lastMeasuredIndex >= 0 ? xOfIndex(lastMeasuredIndex) : plotRight;

  const lastY =
    lastPoint !== undefined && lastPoint.value !== null
      ? yOfValue(lastPoint.value)
      : SVG_HEIGHT / 2;

  const lastUnfavorable =
    lastPoint !== undefined &&
    lastPoint.value !== null &&
    isUnfavorable(lastPoint.value, lastPoint.band, direction);

  const lastColor = lastUnfavorable ? palette.statusWatch : palette.tintPrimary;

  const responder = useMemo(() => {
    const pickIndex = (touchX: number) => {
      if (points.length === 0) return null;

      return clamp(Math.round((touchX - LEFT_INSET) / step), 0, points.length - 1);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > Math.abs(gesture.dy) && Math.abs(gesture.dx) > 4,
      onPanResponderGrant: (event) => {
        onScrubIndex(pickIndex(event.nativeEvent.locationX));
      },
      onPanResponderMove: (event) => {
        onScrubIndex(pickIndex(event.nativeEvent.locationX));
      },
      onPanResponderRelease: () => {
        onScrubIndex(null);
      },
      onPanResponderTerminate: () => {
        onScrubIndex(null);
      },
    });
  }, [points.length, step, onScrubIndex]);

  const onLayout = (event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);

    if (measured > 0 && measured !== width) setWidth(measured);
  };

  const edgeHighY = lastBand === null ? 63 : yOfValue(lastBand.high);
  const edgeLowY = lastBand === null ? 102 : yOfValue(lastBand.low);
  const edgeMidY = (edgeHighY + edgeLowY) / 2;

  const scrubToneColor =
    scrubPoint !== undefined &&
    scrubPoint.value !== null &&
    isUnfavorable(scrubPoint.value, scrubPoint.band, direction)
      ? palette.statusWatch
      : palette.tintPrimary;

  const pillWidth = Math.max(PILL_MIN_WIDTH, (scrubPoint?.scrubLabel.length ?? 8) * 7.2 + 20);

  const pillLeft =
    scrubX === undefined ? 0 : clamp(scrubX - pillWidth / 2, 8, width - pillWidth - 8);

  return (
    <View
      style={{ height: TOTAL_HEIGHT }}
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      {...responder.panHandlers}
    >
      <Svg width={width} height={SVG_HEIGHT}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#8598D9" stopOpacity={0.2} />
            <Stop offset="0.6" stopColor="#C3BAE9" stopOpacity={0.3} />
            <Stop offset="1" stopColor="#EEC9E8" stopOpacity={0.34} />
          </LinearGradient>
        </Defs>
        {bandPath === "" ? undefined : <Path d={bandPath} fill={`url(#${gradientId})`} />}
        {bridges.map((bridge, index) => (
          <Line
            key={`bridge-${String(index)}`}
            x1={bridge.from.x}
            y1={bridge.from.y}
            x2={bridge.to.x}
            y2={bridge.to.y}
            stroke={palette.tintPrimary}
            strokeOpacity={bridge.dimmed ? 0.2 : 0.5}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="0.1 4.4"
          />
        ))}
        {paths.map((segment, index) => (
          <Path
            key={`path-${String(index)}`}
            d={segment.d}
            stroke={segment.tone === "amber" ? palette.statusWatch : palette.tintPrimary}
            strokeOpacity={segment.dimmed ? 0.32 : 1}
            strokeWidth={2.25}
            strokeLinecap={segment.dimmed ? "butt" : "round"}
            strokeLinejoin="round"
            fill="none"
          />
        ))}
        {scrubX === undefined ? undefined : (
          <Line
            x1={Math.round(scrubX) + 0.5}
            y1={PILL_HEIGHT - 1}
            x2={Math.round(scrubX) + 0.5}
            y2={SVG_HEIGHT - 4}
            stroke={palette.inkPrimary}
            strokeOpacity={0.45}
            strokeWidth={1}
          />
        )}
        {lastPoint === undefined || lastPoint.value === null ? undefined : scrubIndex === null ? (
          <>
            <Circle cx={lastX} cy={lastY} r={11} fill={lastColor} fillOpacity={0.14} />
            <Circle
              cx={lastX}
              cy={lastY}
              r={5.25}
              fill={palette.surfaceCard}
              stroke={lastColor}
              strokeWidth={2.5}
            />
          </>
        ) : (
          <Circle cx={lastX} cy={lastY} r={3.25} fill={lastUnfavorable ? "#E1C3A8" : "#B6BDE8"} />
        )}
        {scrubPoint !== undefined && scrubPoint.value !== null && scrubX !== undefined ? (
          <>
            <Circle
              cx={scrubX}
              cy={yOfValue(scrubPoint.value)}
              r={11}
              fill={scrubToneColor}
              fillOpacity={0.16}
            />
            <Circle
              cx={scrubX}
              cy={yOfValue(scrubPoint.value)}
              r={5.25}
              fill={palette.surfaceCard}
              stroke={scrubToneColor}
              strokeWidth={2.5}
            />
          </>
        ) : undefined}
      </Svg>

      {normEdgeLabels === null || lastBand === null ? undefined : (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            right: 20,
            top: Math.max(4, edgeHighY + 2),
            height: Math.max(48, edgeLowY - edgeHighY - 4),
            justifyContent: "space-between",
            alignItems: "flex-end",
          }}
        >
          <Text
            className="font-sans text-[12px] leading-4 text-ink-secondary"
            style={styles.numeric}
          >
            {normEdgeLabels.high}
          </Text>
          {edgeLowY - edgeHighY >= 36 ? (
            <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
              {normEdgeLabels.label}
            </Text>
          ) : (
            <View style={{ top: edgeMidY - edgeHighY }} />
          )}
          <Text
            className="font-sans text-[12px] leading-4 text-ink-secondary"
            style={styles.numeric}
          >
            {normEdgeLabels.low}
          </Text>
        </View>
      )}

      {scrubPoint === undefined ? undefined : (
        <View
          pointerEvents="none"
          testID={testID === undefined ? undefined : `${testID}-pill`}
          style={{
            position: "absolute",
            top: 0,
            left: pillLeft,
            width: pillWidth,
            height: PILL_HEIGHT,
            borderRadius: 999,
            backgroundColor: palette.inkPrimary,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 10,
          }}
        >
          <Text
            className="font-sans-medium text-[12px] leading-4 text-ink-on-haze"
            style={styles.numeric}
            numberOfLines={1}
          >
            {scrubPoint.scrubLabel}
          </Text>
        </View>
      )}

      <View pointerEvents="none" style={{ position: "relative", height: 24 }}>
        {ticks.map((tick) => {
          const centerX = xOfIndex(tick.index);
          const emphasized = tick.emphasized === true && scrubIndex === null;

          return (
            <View
              key={`${String(tick.index)}-${tick.label}`}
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
                  emphasized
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
