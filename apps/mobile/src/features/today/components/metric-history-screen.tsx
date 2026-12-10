import { biomarkerSeries } from "@body-os/client-runtime/telemetry";
import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { MetricTimelineChart } from "../../../shared/charts/index.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { GlassSegmentedControl } from "../../../shared/ui/glass-segmented-control.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { HazeBackground } from "../../../shared/ui/haze-background.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { formatSignalValue } from "../../diagnostics/index.ts";
import {
  buildMetricHistory,
  formatHistoryDiff,
  formatMetricParts,
  formatRangeBounds,
  METRIC_HISTORY_RANGES,
  metricDisplayName,
  SERIES_LOOKBACK_DAYS,
  shiftCalendarDay,
  signalUnfavorableDirection,
  signalUnitFor,
} from "../metric-series.ts";
import type { MetricHistoryPoint, MetricHistoryRange, MetricStanding } from "../metric-series.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type MetricHistoryScreenProps = StaticScreenProps<{
  readonly signal: BaselineSignal;
  readonly day: Day;
}>;

const statusLabelFor = (standing: MetricStanding): string => {
  switch (standing) {
    case "below":
      return m.today_history_status_below();
    case "above":
      return m.today_history_status_above();
    case "in":
      return m.today_history_status_in();
    case "collecting":
      return m.today_history_status_collecting();
    case "missing":
      return m.today_history_status_missing();
  }
};

const HeroMetricValue = ({
  signal,
  point,
}: {
  readonly signal: BaselineSignal;
  readonly point: MetricHistoryPoint | undefined;
}) => {
  const unit = signalUnitFor(signal);

  if (point === undefined || point.value === null) {
    return (
      <Text
        className="font-serif-medium text-[40px] leading-[44px] text-ink-secondary"
        testID="metric-history-hero-value"
      >
        {m.today_metrics_missing_value()}
      </Text>
    );
  }

  const parts = formatMetricParts(signal, point.value, unit);

  if (parts.kind === "duration") {
    return (
      <Text testID="metric-history-hero-value" style={styles.numeric}>
        <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
          {parts.hours}
        </Text>
        <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
          {" h "}
        </Text>
        <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
          {parts.minutes}
        </Text>
        <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
          {" min"}
        </Text>
      </Text>
    );
  }

  return (
    <Text testID="metric-history-hero-value" style={styles.numeric}>
      <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
        {parts.number}
      </Text>
      {parts.unit === "" ? undefined : (
        <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
          {` ${parts.unit}`}
        </Text>
      )}
    </Text>
  );
};

export const MetricHistoryScreen = ({ route }: MetricHistoryScreenProps) => {
  const { signal, day } = route.params;
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [range, setRange] = useState<MetricHistoryRange>(30);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const queryRange = useMemo(
    () => ({ from: shiftCalendarDay(day, -SERIES_LOOKBACK_DAYS), to: day }),
    [day],
  );

  const seriesResult = useAtomValue(biomarkerSeries(queryRange));
  const retry = useAtomRefresh(biomarkerSeries(queryRange));

  const title = metricDisplayName(signal);
  const unit = signalUnitFor(signal);
  const direction = signalUnfavorableDirection(signal);

  const handleScrub = useCallback(
    (next: number | null) => {
      setScrubIndex((previous) => {
        if (next !== null && previous !== next) haptics.selection();

        return next;
      });
    },
    [haptics],
  );

  const history = useMemo(
    () =>
      AsyncResult.match(seriesResult, {
        onInitial: () => undefined,
        onFailure: () => undefined,
        onSuccess: ({ value }) => buildMetricHistory(value, signal, day, range),
      }),
    [seriesResult, signal, day, range],
  );

  const activePoint =
    history === undefined
      ? undefined
      : scrubIndex !== null
        ? history.points[scrubIndex]
        : history.points.at(-1);

  const reversedNights = useMemo(
    () => (history === undefined ? [] : [...history.points].reverse()),
    [history],
  );

  return (
    <HazeBackground variant="dawn">
      <StatusBar barStyle="light-content" />
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingTop: insets.top + 4,
          paddingBottom: insets.bottom + 36,
          paddingHorizontal: 16,
          gap: 12,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between pb-1" testID="metric-history-screen">
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={m.today_history_back()}
            testID="metric-history-back"
            className="active:opacity-70"
          >
            <Glass radius={22} className="size-11 items-center justify-center">
              <Icon name="back" color={palette.inkOnHaze} size={18} />
            </Glass>
          </Pressable>
          <Text
            className="font-serif-medium text-[22px] leading-[26px] text-ink-on-haze"
            accessibilityRole="header"
            testID="metric-history-title"
          >
            {title}
          </Text>
          <View className="size-11" />
        </View>

        <View className="mb-1">
          <GlassSegmentedControl
            segments={[
              { key: "14", label: m.today_history_range_days({ days: 14 }) },
              { key: "30", label: m.today_history_range_days({ days: 30 }) },
              { key: "60", label: m.today_history_range_days({ days: 60 }) },
              { key: "90", label: m.today_history_range_days({ days: 90 }) },
            ]}
            selected={String(range)}
            onSelect={(picked) => {
              haptics.selection();
              setScrubIndex(null);
              const parsed = METRIC_HISTORY_RANGES.find((entry) => String(entry) === picked);

              if (parsed !== undefined) setRange(parsed);
            }}
            testID="metric-history-range"
          />
        </View>

        {AsyncResult.match(seriesResult, {
          onInitial: () => (
            <HeroCard testID="metric-history-skeleton">
              <SkeletonLine variant="caption" width={80} />
              <SkeletonLine variant="title" width={120} />
              <Skeleton height={176} radius={20} />
            </HeroCard>
          ),
          onFailure: ({ cause }) => (
            <Card testID="metric-history-unavailable">
              <Typography variant="body">
                {m.today_history_unavailable({ reason: String(cause) })}
              </Typography>
              <View className="flex-row">
                <QuietButton
                  label={m.today_retry()}
                  onPress={retry}
                  testID="metric-history-retry"
                />
              </View>
            </Card>
          ),
          onSuccess: () =>
            history === undefined ? undefined : (
              <>
                <HeroCard className="gap-3" testID="metric-history-chart-card">
                  <View className="flex-row items-end justify-between gap-3">
                    <View className="gap-0.5">
                      <Typography variant="caption" testID="metric-history-hero-label">
                        {scrubIndex !== null
                          ? m.today_history_that_night()
                          : m.today_history_today()}
                      </Typography>
                      <HeroMetricValue signal={signal} point={activePoint} />
                    </View>
                    <View className="items-end gap-0.5 pb-1">
                      {activePoint !== undefined && activePoint.diffFromMean !== null ? (
                        <Text
                          className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                          style={styles.numeric}
                          testID="metric-history-hero-diff"
                        >
                          {m.today_history_diff_from_mean({
                            diff: formatHistoryDiff(activePoint.diffFromMean, unit),
                          })}
                        </Text>
                      ) : undefined}
                      <Text
                        className={cn(
                          "font-sans-medium text-[15px] leading-5",
                          activePoint?.unfavorable === true
                            ? "text-status-watch"
                            : "text-ink-secondary",
                        )}
                        testID="metric-history-hero-status"
                      >
                        {statusLabelFor(activePoint?.standing ?? "missing")}
                      </Text>
                    </View>
                  </View>

                  {history.measuredCount === 0 ? (
                    <Typography variant="body">{m.today_history_empty()}</Typography>
                  ) : (
                    <View className="-mx-5">
                      <MetricTimelineChart
                        points={history.points}
                        ticks={history.ticks}
                        direction={direction}
                        normEdgeLabels={history.normEdgeLabels}
                        scrubIndex={scrubIndex}
                        onScrubIndex={handleScrub}
                        accessibilityLabel={title}
                        testID="metric-history-chart"
                      />
                    </View>
                  )}

                  <View className="flex-row gap-2 border-t border-surface-divider pt-3.5">
                    <View className="flex-1 gap-0.5">
                      <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
                        {m.today_history_mean_label({ days: range })}
                      </Text>
                      <Text
                        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
                        style={styles.numeric}
                        testID="metric-history-stat-mean"
                      >
                        {history.mean === null
                          ? m.today_fact_missing()
                          : formatSignalValue(signal, history.mean, unit)}
                      </Text>
                    </View>
                    <View className="flex-1 gap-0.5">
                      <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
                        {m.today_history_in_norm_label()}
                      </Text>
                      <Text
                        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
                        style={styles.numeric}
                        testID="metric-history-stat-in-norm"
                      >
                        {history.measuredCount === 0
                          ? m.today_fact_missing()
                          : m.today_history_in_norm_value({
                              inNorm: history.inNormCount,
                              total: history.measuredCount,
                            })}
                      </Text>
                    </View>
                    <View className="flex-1 gap-0.5">
                      <Text className="font-sans text-[12px] leading-4 text-ink-secondary">
                        {m.today_history_range_label()}
                      </Text>
                      <Text
                        className="font-sans-medium text-[15px] leading-5 text-ink-primary"
                        style={styles.numeric}
                        testID="metric-history-stat-range"
                      >
                        {history.min === null || history.max === null
                          ? m.today_fact_missing()
                          : formatRangeBounds(signal, history.min, history.max, unit)}
                      </Text>
                    </View>
                  </View>
                </HeroCard>

                <Card className="gap-0 px-5 pt-4.5 pb-2" testID="metric-history-nights">
                  <View className="mb-1.5 flex-row items-baseline justify-between gap-2">
                    <Typography variant="title">{m.today_history_nights_title()}</Typography>
                    <Typography variant="caption">{m.today_history_nights_subtitle()}</Typography>
                  </View>
                  {reversedNights.map((night, index) => (
                    <View
                      key={night.day}
                      className={cn(
                        "h-11 flex-row items-center",
                        index > 0 ? "border-t border-surface-divider" : undefined,
                      )}
                      testID={`metric-history-night-${night.day}`}
                    >
                      <Text
                        className={cn(
                          "flex-1 text-[15px] leading-5 text-ink-primary",
                          night.isToday ? "font-sans-medium" : "font-sans",
                        )}
                      >
                        {night.dateLabel}
                      </Text>
                      <Text
                        className={cn(
                          "w-20 text-right text-[15px] leading-5",
                          night.value === null
                            ? "font-sans text-ink-secondary"
                            : night.unfavorable
                              ? "font-sans-medium text-status-watch"
                              : "font-sans-medium text-ink-primary",
                        )}
                        style={styles.numeric}
                      >
                        {night.value === null
                          ? m.today_fact_missing()
                          : formatSignalValue(signal, night.value, unit)}
                      </Text>
                      <Text
                        className="w-[76px] text-right font-sans text-[15px] leading-5 text-ink-secondary"
                        style={styles.numeric}
                      >
                        {night.diffFromMean === null
                          ? ""
                          : formatHistoryDiff(night.diffFromMean, unit)}
                      </Text>
                    </View>
                  ))}
                </Card>
              </>
            ),
        })}
      </ScrollView>
    </HazeBackground>
  );
};
