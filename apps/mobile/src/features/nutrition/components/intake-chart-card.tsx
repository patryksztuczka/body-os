import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import { cn } from "@body-os/ui/lib/utils";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { tableDateOf } from "../calendar.ts";
import {
  BAR_WIDTH,
  estimatedCalories,
  fullDaysTarget,
  intakeChartGeometry,
} from "../energy-balance-view.ts";
import type { ChartBar } from "../energy-balance-view.ts";
import { formatWhole } from "../food-day-view.ts";

const CHART_HEIGHT = 120;

const BAR_FILL = "#9aa6e6";

const BEFORE_FILL = "#e6e8f3";

const LINE_WIDTH = 2;

const DASH = "5 4";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
});

export type GoalLine = { readonly calories: number; readonly starting: boolean };

const Bar = ({ bar }: { readonly bar: ChartBar }) => {
  const y = CHART_HEIGHT - bar.height;

  switch (bar.kind) {
    case "full":
      return <Rect x={bar.x} y={y} width={BAR_WIDTH} height={bar.height} rx={3} fill={BAR_FILL} />;
    case "partial":
      return (
        <Rect
          x={bar.x + 0.75}
          y={y + 0.75}
          width={BAR_WIDTH - 1.5}
          height={bar.height - 1.5}
          rx={3}
          fill="none"
          stroke={palette.inkSecondary}
          strokeWidth={1.5}
          strokeDasharray="3 2"
          opacity={0.55}
        />
      );
    case "before":
      return (
        <Rect x={bar.x} y={y} width={BAR_WIDTH} height={bar.height} rx={2} fill={BEFORE_FILL} />
      );
  }
};

type IntakeChartProps = {
  readonly balance: EnergyBalance;
  readonly expenditure: number | null;
  readonly goal: GoalLine | null;
};

const IntakeChart = ({ balance, expenditure, goal }: IntakeChartProps) => {
  const [width, setWidth] = useState(0);

  const geometry = intakeChartGeometry(
    balance.days,
    { expenditure, goal: goal?.calories ?? null },
    { width, height: CHART_HEIGHT },
  );

  return (
    <View
      style={{ height: CHART_HEIGHT }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.expenditure_chart({ count: balance.fullDays })}
      testID="food-expenditure-chart"
    >
      {width > 0 ? (
        <Svg width={width} height={CHART_HEIGHT}>
          {geometry.bars.map((bar) => (
            <Bar key={bar.day} bar={bar} />
          ))}
          {geometry.expenditureY === null ? undefined : (
            <Line
              x1={0}
              x2={width}
              y1={geometry.expenditureY}
              y2={geometry.expenditureY}
              stroke={palette.inkPrimary}
              strokeWidth={LINE_WIDTH}
              strokeDasharray={DASH}
            />
          )}
          {geometry.goalY === null ? undefined : (
            <Line
              x1={0}
              x2={width}
              y1={geometry.goalY}
              y2={geometry.goalY}
              stroke={palette.tintPrimary}
              strokeWidth={LINE_WIDTH}
            />
          )}
        </Svg>
      ) : undefined}
    </View>
  );
};

const LegendText = ({ children }: { readonly children: string }) => (
  <Text className="font-sans text-[12px] leading-4 text-ink-secondary" style={styles.numeric}>
    {children}
  </Text>
);

const Legend = ({
  expenditure,
  goal,
}: {
  readonly expenditure: number | null;
  readonly goal: GoalLine | null;
}) => (
  <View className="flex-row flex-wrap gap-x-3.5 gap-y-1.5" testID="food-expenditure-legend">
    {expenditure === null ? undefined : (
      <View className="flex-row items-center gap-1.5">
        <View className="w-3.5 border-t-2 border-dashed border-ink-primary" />
        <LegendText>
          {m.expenditure_legend_expenditure({ kcal: formatWhole(expenditure) })}
        </LegendText>
      </View>
    )}
    {goal === null ? undefined : (
      <View className="flex-row items-center gap-1.5">
        <View className="h-0.5 w-3.5 bg-tint-primary" />
        <LegendText>
          {goal.starting
            ? m.expenditure_legend_starting_goal({ kcal: formatWhole(goal.calories) })
            : m.expenditure_legend_goal({ kcal: formatWhole(goal.calories) })}
        </LegendText>
      </View>
    )}
    <View className="flex-row items-center gap-1.5">
      <View className="h-2.5 w-2 rounded-xs border-[1.5px] border-dashed border-ink-secondary/60" />
      <LegendText>{m.expenditure_legend_partial()}</LegendText>
    </View>
  </View>
);

type StatTone = "plain" | "muted" | "good";

const toneClass: Readonly<Record<StatTone, string>> = {
  plain: "text-ink-primary",
  muted: "text-ink-secondary",
  good: "text-status-ok",
};

const Stat = ({
  label,
  value,
  tone = "plain",
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: StatTone;
  readonly testID: string;
}) => (
  <View className="flex-1 basis-0 gap-0.75">
    <Text className="font-sans text-[12px] leading-4 text-ink-secondary">{label}</Text>
    <Text
      className={cn("font-sans-medium text-[15px] leading-5", toneClass[tone])}
      style={styles.numeric}
      numberOfLines={1}
      testID={testID}
    >
      {value}
    </Text>
  </View>
);

const trendStat = (balance: EnergyBalance) => {
  const change = balance.weightTrendChangeKg;

  if (change === null || estimatedCalories(balance) === null) {
    return { value: m.expenditure_too_early(), tone: "muted" as const };
  }

  return {
    value: m.expenditure_kg_value({ kg: formatDecimal(change, 1) }),
    tone: change < 0 ? ("good" as const) : ("plain" as const),
  };
};

const fullDaysStat = (balance: EnergyBalance) =>
  m.expenditure_count_of({
    count: String(balance.fullDays),
    total: String(fullDaysTarget(balance)),
  });

const NumbersTable = ({ balance }: { readonly balance: EnergyBalance }) => {
  const started = balance.days.findIndex((day) => day.full || day.calories > 0);
  const rows = started === -1 ? [] : [...balance.days.slice(started)].reverse();

  return (
    <View className="border-t border-surface-divider pt-3" testID="food-expenditure-table">
      <View className="flex-row pb-1.5">
        <Text className="flex-1 font-sans text-[12px] leading-4 text-ink-secondary">
          {m.expenditure_table_day()}
        </Text>
        <Text className="flex-1 text-right font-sans text-[12px] leading-4 text-ink-secondary">
          {m.expenditure_table_intake()}
        </Text>
        <Text className="w-16 text-right font-sans text-[12px] leading-4 text-ink-secondary">
          {m.expenditure_table_goal()}
        </Text>
      </View>
      {rows.map((row) => (
        <View
          key={row.day}
          className="flex-row border-t border-surface-divider py-1.5"
          testID={`food-expenditure-row-${row.day}`}
        >
          <Text className="flex-1 font-sans text-[13px] leading-[17px] text-ink-primary">
            {tableDateOf(row.day)}
          </Text>
          <Text
            className={cn(
              "flex-1 text-right font-sans-medium text-[13px] leading-[17px]",
              row.full ? "text-ink-primary" : "text-ink-secondary",
            )}
            style={styles.numeric}
          >
            {row.full
              ? formatWhole(row.calories)
              : m.expenditure_table_partial({ kcal: formatWhole(row.calories) })}
          </Text>
          <Text
            className="w-16 text-right font-sans text-[13px] leading-[17px] text-ink-secondary"
            style={styles.numeric}
          >
            {row.goalCalories === null ? m.expenditure_table_none() : formatWhole(row.goalCalories)}
          </Text>
        </View>
      ))}
    </View>
  );
};

type IntakeChartCardProps = {
  readonly balance: EnergyBalance;
  readonly goal: GoalLine | null;
};

export const IntakeChartCard = ({ balance, goal }: IntakeChartCardProps) => {
  const haptics = useHaptics();
  const [showNumbers, setShowNumbers] = useState(false);

  const expenditure = estimatedCalories(balance);

  const trend = trendStat(balance);

  return (
    <HeroCard className="gap-3.5" testID="food-expenditure-intake">
      <View className="flex-row items-baseline justify-between">
        <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
          {expenditure === null
            ? m.expenditure_chart_since_start()
            : m.expenditure_chart_window({ days: String(balance.windowDays) })}
        </Text>
        <Pressable
          onPress={() => {
            haptics.selection();
            setShowNumbers((shown) => !shown);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ expanded: showNumbers }}
          testID="food-expenditure-numbers"
          className="active:opacity-70"
        >
          <Text className="font-sans-medium text-[13px] leading-[17px] text-tint-primary">
            {showNumbers ? m.expenditure_numbers_hide() : m.expenditure_numbers_show()}
          </Text>
        </Pressable>
      </View>
      <IntakeChart balance={balance} expenditure={expenditure} goal={goal} />
      <Legend expenditure={expenditure} goal={goal} />
      <View className="flex-row gap-2 border-t border-surface-divider pt-3">
        <Stat
          label={m.expenditure_average()}
          value={
            balance.averageIntake === null
              ? m.expenditure_too_early()
              : m.expenditure_kcal_value({ kcal: formatWhole(balance.averageIntake) })
          }
          tone={balance.averageIntake === null ? "muted" : "plain"}
          testID="food-expenditure-average"
        />
        <Stat
          label={m.expenditure_trend()}
          value={trend.value}
          tone={trend.tone}
          testID="food-expenditure-trend"
        />
        <Stat
          label={m.expenditure_full_days()}
          value={fullDaysStat(balance)}
          testID="food-expenditure-full-days"
        />
      </View>
      {showNumbers ? <NumbersTable balance={balance} /> : undefined}
    </HeroCard>
  );
};
