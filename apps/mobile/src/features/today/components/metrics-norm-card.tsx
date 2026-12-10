import { syncTelemetryNow } from "@body-os/client-runtime/telemetry";
import type { BaselineSignal, EvidenceItem } from "@body-os/domain/diagnostics/diagnostics";
import { BASELINE_WINDOW_DAYS } from "@body-os/domain/diagnostics/diagnostics";
import type { Day } from "@body-os/domain/telemetry/day";
import type { MetricSeries } from "@body-os/domain/telemetry/telemetry";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Cause, Exit, Match, Option } from "effect";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { isUnfavorable, MetricSparkline } from "../../../shared/charts/index.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  formatDayGenitive,
  formatMetricParts,
  formatNormText,
  indexSignalSeries,
  isBaselineSignal,
  lastMeasuredDayInSeries,
  metricDisplayName,
  normBoundsOf,
  orderTodayEvidence,
  signalUnfavorableDirection,
  SPARKLINE_DAYS,
  sparklineValuesFor,
} from "../metric-series.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const MetricValueText = ({
  signal,
  item,
  outOfNorm,
  testID,
}: {
  readonly signal: BaselineSignal;
  readonly item: EvidenceItem;
  readonly outOfNorm: boolean;
  readonly testID: string;
}) => {
  if (item.value === null) {
    return (
      <Text className="font-sans text-[15px] leading-6 text-ink-secondary" testID={testID}>
        {m.today_metrics_missing_value()}
      </Text>
    );
  }

  const parts = formatMetricParts(signal, item.value, item.unit);
  const valueClass = outOfNorm ? "text-status-watch" : "text-ink-primary";

  if (parts.kind === "duration") {
    return (
      <Text testID={testID} style={styles.numeric}>
        <Text className={cn("font-serif-medium text-[21px] leading-[26px]", valueClass)}>
          {parts.hours}
        </Text>
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">{" h "}</Text>
        <Text className={cn("font-serif-medium text-[21px] leading-[26px]", valueClass)}>
          {parts.minutes}
        </Text>
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">{" min"}</Text>
      </Text>
    );
  }

  return (
    <Text testID={testID} style={styles.numeric}>
      <Text className={cn("font-serif-medium text-[21px] leading-[26px]", valueClass)}>
        {parts.number}
      </Text>
      {parts.unit === "" ? undefined : (
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
          {` ${parts.unit}`}
        </Text>
      )}
    </Text>
  );
};

const MetricRow = ({
  item,
  signal,
  series,
  selectedDay,
  outOfNorm,
  divided,
  onOpen,
}: {
  readonly item: EvidenceItem;
  readonly signal: BaselineSignal;
  readonly series: MetricSeries | undefined;
  readonly selectedDay: Day;
  readonly outOfNorm: boolean;
  readonly divided: boolean;
  readonly onOpen: () => void;
}) => {
  const norm = normBoundsOf(item);
  const direction = signalUnfavorableDirection(signal);
  const valuesByDay = indexSignalSeries(series, signal);
  const sparkValues = sparklineValuesFor(valuesByDay, selectedDay, item.value);
  const name = metricDisplayName(signal);
  const normText = formatNormText(signal, item.unit, norm, item.sampleCount, item.minimumSample);
  const testID = `today-metric-${signal}`;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${normText}`}
      testID={testID}
      className={cn(
        "min-h-[66px] flex-row items-center gap-2.5 py-2.5 active:opacity-70",
        divided ? "border-t border-surface-divider" : undefined,
      )}
    >
      <View className="flex-1 gap-0.5">
        <Typography variant="label" numberOfLines={1}>
          {name}
        </Typography>
        <View className="flex-row flex-wrap items-baseline gap-2">
          <MetricValueText
            signal={signal}
            item={item}
            outOfNorm={outOfNorm}
            testID={`${testID}-value`}
          />
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            style={styles.numeric}
            testID={`${testID}-norm`}
          >
            {normText}
          </Text>
        </View>
      </View>
      <MetricSparkline
        values={sparkValues}
        norm={norm}
        direction={direction}
        hasToday={item.value !== null}
        testID={`${testID}-sparkline`}
      />
      <Icon name="forward" color={palette.inkSecondary} size={14} />
    </Pressable>
  );
};

type MetricsNormCardProps = {
  readonly evidence: ReadonlyArray<EvidenceItem>;
  readonly series: MetricSeries | undefined;
  readonly selectedDay: Day;
  readonly onOpenMetric: (signal: BaselineSignal) => void;
};

export const MetricsNormCard = ({
  evidence,
  series,
  selectedDay,
  onOpenMetric,
}: MetricsNormCardProps) => {
  const haptics = useHaptics();
  const [syncState, syncNow] = useAtom(syncTelemetryNow, { mode: "promiseExit" });
  const [syncError, setSyncError] = useState<string | undefined>(undefined);

  const ordered = orderTodayEvidence(evidence);

  if (ordered.length === 0) return undefined;

  const hasAnyTonight = ordered.some((item) => item.value !== null);
  const windowDays = ordered[0]?.windowDays ?? BASELINE_WINDOW_DAYS;
  const lastMeasuredDay = lastMeasuredDayInSeries(series, selectedDay);

  const handleSync = () => {
    setSyncError(undefined);
    void syncNow().then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();

        return;
      }

      haptics.failure();

      const reason = Option.match(Cause.findErrorOption(exit.cause), {
        onNone: () => Cause.pretty(exit.cause),
        onSome: Match.valueTags({
          UnauthorizedError: () => m.auth_session_expired(),
          TelemetryUnavailableError: ({ reason: detail }) => detail,
          TelemetryInvalidDayRangeError: () => m.diagnostics_period_invalid(),
          TelemetryDayRangeTooLongError: () => m.diagnostics_period_invalid(),
          TelemetryProviderConnectionNotFoundError: ({ message }) => message,
          TelemetryProviderAuthError: ({ reason: detail }) => detail,
          TelemetryProviderRateLimitedError: ({ message }) => message,
          TelemetryProviderUnavailableError: ({ reason: detail }) => detail,
        }),
      });

      setSyncError(m.today_metrics_sync_failed({ reason }));
    });
  };

  if (!hasAnyTonight) {
    return (
      <Card className="gap-0 px-5 pt-5 pb-2" testID="today-metrics-card">
        <Typography variant="title" className="mb-3.5">
          {m.today_metrics_title()}
        </Typography>
        <View
          className="-mx-3 mb-3.5 gap-3 rounded-[20px] bg-surface-quiet p-3.5"
          testID="today-metrics-empty-banner"
        >
          <View className="gap-0.5">
            <Typography variant="label">{m.today_metrics_no_tonight_title()}</Typography>
            {lastMeasuredDay === null ? undefined : (
              <Typography variant="caption">
                {m.today_metrics_last_measurement({ date: formatDayGenitive(lastMeasuredDay) })}
              </Typography>
            )}
          </View>
          <PrimaryButton
            label={syncState.waiting ? m.today_metrics_syncing() : m.today_metrics_sync()}
            onPress={handleSync}
            disabled={syncState.waiting}
            testID="today-sync-watch"
          />
          {syncError === undefined ? undefined : (
            <Typography variant="caption" className="text-status-alert" testID="today-sync-error">
              {syncError}
            </Typography>
          )}
        </View>
        <View className="mb-1 flex-row items-center justify-between">
          <Typography variant="caption" className="font-sans-medium">
            {m.today_metrics_tonight()}
          </Typography>
          <View className="w-[116px]">
            <Typography variant="caption">
              {m.today_metrics_sparkline_nights({ count: SPARKLINE_DAYS })}
            </Typography>
          </View>
        </View>
        {ordered.map((item, index) => {
          if (!isBaselineSignal(item.signal)) return undefined;

          const signal = item.signal;

          return (
            <MetricRow
              key={signal}
              item={item}
              signal={signal}
              series={series}
              selectedDay={selectedDay}
              outOfNorm={false}
              divided={index > 0}
              onOpen={() => onOpenMetric(signal)}
            />
          );
        })}
      </Card>
    );
  }

  const outRows: Array<{ readonly item: EvidenceItem; readonly signal: BaselineSignal }> = [];
  const inRows: Array<{ readonly item: EvidenceItem; readonly signal: BaselineSignal }> = [];
  let inNormCount = 0;

  for (const item of ordered) {
    if (!isBaselineSignal(item.signal)) continue;

    const signal = item.signal;
    const norm = normBoundsOf(item);
    const direction = signalUnfavorableDirection(signal);
    const unfavorable = item.value !== null && isUnfavorable(item.value, norm, direction);

    if (unfavorable) {
      outRows.push({ item, signal });
    } else {
      if (item.value !== null && norm !== null) inNormCount += 1;

      inRows.push({ item, signal });
    }
  }

  const totalCount = outRows.length + inRows.length;

  return (
    <Card className="gap-0 px-5 pt-5 pb-2" testID="today-metrics-card">
      <View className="mb-3.5 gap-1">
        <Typography variant="title">{m.today_metrics_title()}</Typography>
        <Typography variant="caption" testID="today-metrics-subtitle">
          {m.today_metrics_subtitle({
            inNorm: inNormCount,
            total: totalCount,
            days: windowDays,
          })}
        </Typography>
      </View>

      {outRows.length === 0 ? undefined : (
        <View testID="today-metrics-out">
          <View className="mt-0.5 mb-1 flex-row items-center justify-between">
            <Typography variant="caption" className="font-sans-medium text-status-watch">
              {m.today_metrics_out_of_norm()}
            </Typography>
            <View className="w-[116px]">
              <Typography variant="caption">
                {m.today_metrics_sparkline_nights({ count: SPARKLINE_DAYS })}
              </Typography>
            </View>
          </View>
          {outRows.map(({ item, signal }, index) => (
            <MetricRow
              key={signal}
              item={item}
              signal={signal}
              series={series}
              selectedDay={selectedDay}
              outOfNorm
              divided={index > 0}
              onOpen={() => onOpenMetric(signal)}
            />
          ))}
        </View>
      )}

      {inRows.length === 0 ? undefined : (
        <View className={cn(outRows.length > 0 && "mt-3.5")} testID="today-metrics-in">
          <View className="mb-1 flex-row items-center justify-between">
            <Typography variant="caption" className="font-sans-medium">
              {m.today_metrics_in_norm()}
            </Typography>
            {outRows.length === 0 ? (
              <View className="w-[116px]">
                <Typography variant="caption">
                  {m.today_metrics_sparkline_nights({ count: SPARKLINE_DAYS })}
                </Typography>
              </View>
            ) : undefined}
          </View>
          {inRows.map(({ item, signal }, index) => (
            <MetricRow
              key={signal}
              item={item}
              signal={signal}
              series={series}
              selectedDay={selectedDay}
              outOfNorm={false}
              divided={index > 0}
              onOpen={() => onOpenMetric(signal)}
            />
          ))}
        </View>
      )}
    </Card>
  );
};
