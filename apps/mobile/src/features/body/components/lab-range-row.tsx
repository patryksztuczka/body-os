import type { AssessedLabResult, Bounds } from "@body-os/domain/body/lab-panel";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { View } from "react-native";
import Svg, { Circle, Rect } from "react-native-svg";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { labRangeScale, labStanding } from "../lab-range.ts";
import type { LabStanding } from "../lab-range.ts";
import { biomarkerLabel, labStandingLabel } from "../labels.ts";
import { useMeasuredWidth } from "./use-measured-width.ts";

const BAR = { height: 16, track: 6 };

const standingDot: Readonly<Record<LabStanding, string>> = {
  optimal: palette.statusOk,
  watch: palette.statusWatch,
  alert: palette.statusAlert,
  "lab-normal": palette.inkSecondary,
  unknown: palette.inkSecondary,
};

const standingPill: Readonly<Record<LabStanding, string>> = {
  optimal: "bg-status-ok-bg text-status-ok",
  watch: "bg-status-watch-bg text-status-watch",
  alert: "bg-status-alert-bg text-status-alert",
  "lab-normal": "bg-surface-quiet text-ink-secondary",
  unknown: "bg-surface-quiet text-ink-secondary",
};

const rangeText = ({ min, max }: Bounds) =>
  Option.match(min, {
    onNone: () => Option.match(max, { onNone: () => "", onSome: (to) => `≤ ${decimalText(to)}` }),
    onSome: (from) =>
      Option.match(max, {
        onNone: () => `≥ ${decimalText(from)}`,
        onSome: (to) => `${decimalText(from)}–${decimalText(to)}`,
      }),
  });

const RangeBar = ({
  result,
  standing,
}: {
  readonly result: AssessedLabResult;
  readonly standing: LabStanding;
}) => {
  const [width, onLayout] = useMeasuredWidth();
  const scale = labRangeScale(result, width);
  const top = (BAR.height - BAR.track) / 2;

  return (
    <View style={{ height: BAR.height }} onLayout={onLayout}>
      {width > 0 ? (
        <Svg width={width} height={BAR.height}>
          <Rect
            x={0}
            y={top}
            width={width}
            height={BAR.track}
            rx={BAR.track / 2}
            fill={palette.surfaceQuiet}
          />
          {Option.match(scale.lab, {
            onNone: () => undefined,
            onSome: ({ from, to }) => (
              <Rect
                x={from}
                y={top}
                width={Math.max(to - from, 1)}
                height={BAR.track}
                rx={BAR.track / 2}
                fill={palette.tintSoft}
              />
            ),
          })}
          {Option.match(scale.optimal, {
            onNone: () => undefined,
            onSome: ({ from, to }) => (
              <Rect
                x={from}
                y={top}
                width={Math.max(to - from, 1)}
                height={BAR.track}
                rx={BAR.track / 2}
                fill={palette.statusOkBg}
                stroke={palette.statusOk}
                strokeOpacity={0.35}
                strokeWidth={1}
              />
            ),
          })}
          <Circle
            cx={Math.min(Math.max(scale.value, 6), width - 6)}
            cy={BAR.height / 2}
            r={5.5}
            fill={standingDot[standing]}
            stroke={palette.surfaceCard}
            strokeWidth={2}
          />
        </Svg>
      ) : undefined}
    </View>
  );
};

export const LabRangeRow = ({
  result,
  testID,
}: {
  readonly result: AssessedLabResult;
  readonly testID: string;
}) => {
  const standing = labStanding(result);
  const name = biomarkerLabel(result.biomarker);

  const ranges = [
    ...Option.toArray(
      Option.map(result.optimalRange, (bounds) =>
        m.body_lab_range_optimal({ range: rangeText(bounds) }),
      ),
    ),
    ...Option.toArray(
      Option.map(result.labRange, (bounds) => m.body_lab_range_lab({ range: rangeText(bounds) })),
    ),
  ];

  return (
    <View
      className="gap-2 py-3"
      accessible
      accessibilityLabel={m.body_lab_result({
        biomarker: name,
        value: decimalText(result.value),
        unit: result.unit,
        standing: labStandingLabel[standing](),
      })}
      testID={testID}
    >
      <View className="flex-row items-baseline justify-between gap-3">
        <Typography variant="label" className="flex-1">
          {result.computed ? `${name} · ${m.body_lab_result_computed()}` : name}
        </Typography>
        <Typography variant="label" numeric testID={`${testID}-value`}>
          {decimalText(result.value)}{" "}
          <Typography variant="caption" numeric>
            {result.unit}
          </Typography>
        </Typography>
      </View>
      <RangeBar result={result} standing={standing} />
      <View className="flex-row items-center justify-between gap-3">
        <Typography variant="caption" numeric className="flex-1">
          {ranges.join(" · ")}
        </Typography>
        <Typography
          variant="caption"
          className={cn(
            "overflow-hidden rounded-full px-2 py-0.5 font-sans-medium",
            standingPill[standing],
          )}
          testID={`${testID}-standing`}
        >
          {labStandingLabel[standing]()}
        </Typography>
      </View>
    </View>
  );
};
