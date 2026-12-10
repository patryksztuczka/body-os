import { useId } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { palette } from "../ui/palette.ts";
import { isUnfavorable, splitSeriesByBand } from "./spline.ts";
import type { BandBounds, UnfavorableDirection } from "./spline.ts";

const WIDTH = 92;

const HEIGHT = 52;

const BAND_TOP = 10;

const BAND_HEIGHT = 20;

const BAND_BOTTOM = BAND_TOP + BAND_HEIGHT;

const TODAY_X = 83;

const START_X = 1;

const clampY = (y: number) => Math.max(-2, Math.min(42, y));

type MetricSparklineProps = {
  readonly values: ReadonlyArray<number | null>;
  readonly norm: BandBounds | null;
  readonly direction: UnfavorableDirection;
  readonly hasToday: boolean;
  readonly testID?: string;
};

export const MetricSparkline = ({
  values,
  norm,
  direction,
  hasToday,
  testID,
}: MetricSparklineProps) => {
  const rawId = useId();
  const gradientId = `spark-band-${rawId.replaceAll(/[^a-zA-Z0-9_-]/g, "")}`;
  const count = Math.max(values.length, 2);
  const step = (TODAY_X - START_X) / (count - 1);

  const finiteValues = values.filter((value): value is number => value !== null);

  const { yOfValue, valueOfY } = (() => {
    if (norm !== null && norm.high > norm.low) {
      const span = norm.high - norm.low;

      return {
        yOfValue: (value: number) =>
          clampY(BAND_BOTTOM - (BAND_HEIGHT * (value - norm.low)) / span),
        valueOfY: (y: number) => norm.low + ((BAND_BOTTOM - y) / BAND_HEIGHT) * span,
      };
    }

    const min = finiteValues.length > 0 ? Math.min(...finiteValues) : 0;
    const max = finiteValues.length > 0 ? Math.max(...finiteValues) : 1;
    const span = max > min ? max - min : 1;

    return {
      yOfValue: (value: number) => clampY(BAND_BOTTOM - (BAND_HEIGHT * (value - min)) / span),
      valueOfY: (y: number) => min + ((BAND_BOTTOM - y) / BAND_HEIGHT) * span,
    };
  })();

  const samples = values.map((value, index) => ({
    x: START_X + index * step,
    value,
    band: norm,
  }));

  const { paths, bridges } = splitSeriesByBand(samples, yOfValue, valueOfY, direction);

  const lastMeasuredIndex = (() => {
    for (let i = values.length - 1; i >= 0; i -= 1) {
      if (values[i] !== null) return i;
    }

    return -1;
  })();

  const lastValue = lastMeasuredIndex >= 0 ? (values[lastMeasuredIndex] ?? null) : null;
  const lastX = lastMeasuredIndex >= 0 ? START_X + lastMeasuredIndex * step : TODAY_X;
  const lastY = lastValue !== null ? yOfValue(lastValue) : BAND_TOP + BAND_HEIGHT / 2;
  const lastOut = lastValue !== null && isUnfavorable(lastValue, norm, direction);
  const stateColor = lastOut ? palette.statusWatch : palette.tintPrimary;

  return (
    <View style={{ width: WIDTH, height: HEIGHT }} testID={testID}>
      <Svg width={WIDTH} height={HEIGHT} viewBox={`0 -6 ${String(WIDTH)} ${String(HEIGHT)}`}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#8598D9" stopOpacity={0.2} />
            <Stop offset="0.6" stopColor="#C3BAE9" stopOpacity={0.3} />
            <Stop offset="1" stopColor="#EEC9E8" stopOpacity={0.34} />
          </LinearGradient>
        </Defs>
        {norm === null ? undefined : (
          <Rect
            x={0}
            y={BAND_TOP}
            width={WIDTH}
            height={BAND_HEIGHT}
            rx={4}
            fill={`url(#${gradientId})`}
          />
        )}
        {bridges.map((bridge, index) => (
          <Line
            key={`bridge-${String(index)}`}
            x1={bridge.from.x}
            y1={bridge.from.y}
            x2={bridge.to.x}
            y2={bridge.to.y}
            stroke={palette.tintPrimary}
            strokeOpacity={0.3}
            strokeWidth={1.75}
            strokeLinecap="round"
          />
        ))}
        {paths.map((segment, index) => (
          <Path
            key={`path-${String(index)}`}
            d={segment.d}
            stroke={segment.tone === "amber" ? palette.statusWatch : palette.tintPrimary}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ))}
        {lastValue === null ? undefined : hasToday && lastMeasuredIndex === values.length - 1 ? (
          <>
            <Circle cx={lastX} cy={lastY} r={7.5} fill={stateColor} fillOpacity={0.14} />
            <Circle
              cx={lastX}
              cy={lastY}
              r={3.75}
              fill={palette.surfaceCard}
              stroke={stateColor}
              strokeWidth={2}
            />
          </>
        ) : (
          <Circle cx={lastX} cy={lastY} r={2.75} fill={palette.tintPrimary} />
        )}
      </Svg>
    </View>
  );
};
