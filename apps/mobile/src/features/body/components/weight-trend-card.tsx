import type { WeightSummary } from "@body-os/domain/body/body-and-labs";
import { Option } from "effect";
import { View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal, formatSignedDecimal } from "../../../shared/decimal.ts";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { weightTrendGeometry } from "../weight-trend-geometry.ts";
import { useMeasuredWidth } from "./use-measured-width.ts";

const CHART = { height: 120, inset: 8 };

const WeightTrendChart = ({ weight }: { readonly weight: WeightSummary }) => {
  const [width, onLayout] = useMeasuredWidth();

  return Option.match(weightTrendGeometry(weight.weightTrend, { ...CHART, width }), {
    onNone: () => <Typography variant="caption">{m.body_weight_chart_needs_two()}</Typography>,
    onSome: (geometry) => (
      <View
        style={{ height: CHART.height }}
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={m.body_weight_chart({
          count: weight.weightTrend.length,
          from: formatDecimal(geometry.lowestKg, 1),
          to: formatDecimal(geometry.highestKg, 1),
        })}
        testID="body-weight-chart"
      >
        {width > 0 ? (
          <Svg width={width} height={CHART.height}>
            <Line
              x1={0}
              x2={width}
              y1={CHART.height - 1}
              y2={CHART.height - 1}
              stroke={palette.surfaceDivider}
              strokeWidth={1}
            />
            {geometry.weighIns.map((point, index) => (
              <Circle
                key={`${String(index)}-${String(point.x)}`}
                cx={point.x}
                cy={point.y}
                r={2.5}
                fill={palette.inkSecondary}
                opacity={0.45}
              />
            ))}
            <Path
              d={geometry.trendPath}
              stroke={palette.tintPrimary}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : undefined}
      </View>
    ),
  });
};

export const WeightTrendCard = ({ weight }: { readonly weight: WeightSummary }) => {
  const latest = weight.weightTrend.at(-1);

  if (latest === undefined) {
    return (
      <HeroCard testID="body-weight-trend">
        <Typography variant="title">{m.body_weight_empty_title()}</Typography>
        <Typography variant="body">{m.body_weight_empty_body()}</Typography>
      </HeroCard>
    );
  }

  const trendKg = Option.getOrElse(weight.trendKg, () => latest.trendKg);

  return (
    <HeroCard testID="body-weight-trend">
      <Typography variant="caption">{m.body_weight_title()}</Typography>
      <View className="flex-row items-end justify-between gap-4">
        <Typography
          variant="title"
          className="text-[40px] leading-[44px]"
          numeric
          testID="body-weight-trend-kg"
        >
          {m.body_kg({ value: formatDecimal(trendKg, 1) })}
        </Typography>
        <View className="items-end gap-0.5">
          <Typography variant="caption">{m.body_weight_weekly_change()}</Typography>
          <Typography variant="label" numeric testID="body-weekly-change">
            {Option.match(weight.weeklyChangeKg, {
              onNone: () => m.body_weight_weekly_change_missing(),
              onSome: (change) =>
                m.body_weight_kg_per_week({ value: formatSignedDecimal(change, 2) }),
            })}
          </Typography>
        </View>
      </View>
      <Typography variant="caption" numeric testID="body-weight-latest">
        {m.body_weight_latest({ value: formatDecimal(latest.weighIn.weightKg, 1) })}
      </Typography>
      <WeightTrendChart weight={weight} />
    </HeroCard>
  );
};
