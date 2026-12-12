import type { BodyClientError } from "@body-os/client-runtime/body";
import type { WeightSummary } from "@body-os/domain/body/body-and-labs";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import { useAtom } from "@effect/atom-react";
import { Match, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { AreaTrendChart } from "../../../shared/charts/index.ts";
import { formatDecimal, formatSignedDecimal } from "../../../shared/decimal.ts";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { syncAppleHealth } from "../api/apple-health.atoms.ts";
import type { AppleHealthError } from "../api/apple-health.ts";
import {
  buildWeightChartData,
  formatRelativeDay,
  formatWeightTick,
  localClockOfUtc,
  localDayOfUtc,
} from "../body-history.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type SyncResult = AsyncResult.AsyncResult<number, AppleHealthError | BodyClientError>;

const syncFeedbackOf = (result: SyncResult): string | undefined => {
  if (result.waiting) return m.body_apple_health_syncing();

  return AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: ({ value }) =>
      value === 0 ? m.body_apple_health_nothing() : m.body_apple_health_synced({ count: value }),
    onError: Match.valueTags({
      AppleHealthUnavailableError: () => m.body_apple_health_unavailable(),
      AppleHealthReadError: ({ reason }) => m.body_apple_health_failed({ reason }),
      BodyUnavailableError: ({ reason }) => m.body_save_failed({ reason }),
      UnauthorizedError: () => m.auth_session_expired(),
    }),
    onDefect: (defect) => m.body_apple_health_failed({ reason: String(defect) }),
  });
};

type WeightTrendCardProps = {
  readonly weight: WeightSummary;
  readonly onAddWeighIn: () => void;
  readonly onEditLatestWeighIn: (weighIn: WeighIn) => void;
};

export const WeightTrendCard = ({
  weight,
  onAddWeighIn,
  onEditLatestWeighIn,
}: WeightTrendCardProps) => {
  const [syncResult, sync] = useAtom(syncAppleHealth);
  const latest = weight.weightTrend.at(-1);
  const today = dayOf(localNow());
  const chartData = buildWeightChartData(weight.weightTrend);
  const feedback = syncFeedbackOf(syncResult);

  const actions = (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <Pressable
          onPress={() => sync()}
          disabled={syncResult.waiting}
          accessibilityRole="button"
          accessibilityState={{ disabled: syncResult.waiting }}
          testID="body-apple-health-action"
          className="h-11 flex-1 flex-row items-center justify-center gap-2 rounded-full bg-tint-soft px-4 active:opacity-70 disabled:opacity-50"
        >
          <Icon name="refresh" color={palette.tintPrimary} size={16} />
          <Text className="font-sans-medium text-[14px] leading-5 text-tint-primary">
            {m.body_apple_health_sync()}
          </Text>
        </Pressable>
        <Pressable
          onPress={onAddWeighIn}
          accessibilityRole="button"
          testID="body-weigh-in-open"
          className="h-11 flex-1 flex-row items-center justify-center gap-2 rounded-full bg-tint-soft px-4 active:opacity-70"
        >
          <Icon name="plus" color={palette.tintPrimary} size={16} />
          <Text className="font-sans-medium text-[14px] leading-5 text-tint-primary">
            {m.body_weight_add()}
          </Text>
        </Pressable>
      </View>
      {feedback === undefined ? undefined : (
        <Typography variant="caption" testID="body-apple-health-status">
          {feedback}
        </Typography>
      )}
    </View>
  );

  if (latest === undefined) {
    return (
      <HeroCard className="gap-3.5" testID="body-weight-trend">
        <View className="gap-1">
          <Typography variant="title">{m.body_weight_empty_title()}</Typography>
          <Typography variant="body">{m.body_weight_empty_body()}</Typography>
        </View>
        {actions}
      </HeroCard>
    );
  }

  const trendKg = Option.getOrElse(weight.trendKg, () => latest.trendKg);
  const lastDay = localDayOfUtc(latest.weighIn.takenAt);
  const lastTime = localClockOfUtc(latest.weighIn.takenAt);

  const sourceLabel =
    latest.weighIn.source === "apple-health"
      ? m.body_weight_source_apple_health()
      : m.body_weight_source_manual();

  return (
    <HeroCard className="gap-3.5" testID="body-weight-trend">
      <View className="flex-row items-end justify-between gap-3">
        <View className="gap-0.5">
          <Typography variant="caption">{m.body_weight_title()}</Typography>
          <Text style={styles.numeric} testID="body-weight-trend-kg">
            <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
              {formatDecimal(trendKg, 1)}
            </Text>
            <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
              {" kg"}
            </Text>
          </Text>
        </View>
        <View className="items-end gap-0.5 pb-1">
          <Typography variant="caption">{m.body_weight_weekly_change()}</Typography>
          <Typography variant="label" numeric testID="body-weekly-change">
            {Option.match(weight.weeklyChangeKg, {
              onNone: () => m.body_weight_weekly_change_missing(),
              onSome: (change) => m.body_kg({ value: formatSignedDecimal(change, 2) }),
            })}
          </Typography>
        </View>
      </View>

      {Option.match(chartData, {
        onNone: () => <Typography variant="caption">{m.body_weight_chart_needs_two()}</Typography>,
        onSome: (data) => (
          <View className="-mx-5">
            <AreaTrendChart
              points={data.points}
              ticks={data.ticks}
              svgHeight={140}
              startAtLeftEdge
              showStems
              formatTick={formatWeightTick}
              accessibilityLabel={m.body_weight_chart({
                count: weight.weightTrend.length,
                from: formatDecimal(data.lowestKg, 1),
                to: formatDecimal(data.highestKg, 1),
              })}
              testID="body-weight-chart"
            />
          </View>
        ),
      })}

      <Pressable
        onPress={() => onEditLatestWeighIn(latest.weighIn)}
        accessibilityRole="button"
        accessibilityLabel={m.body_weight_latest_edit_label()}
        className="flex-row items-center justify-between gap-3 rounded-[20px] bg-surface-quiet px-4 py-3 active:opacity-70"
        testID="body-weight-latest"
      >
        <View className="flex-1 gap-0.5">
          <Typography variant="label">{m.body_weight_last_title()}</Typography>
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            style={styles.numeric}
          >
            {m.body_weight_last_meta({
              day: formatRelativeDay(lastDay, today),
              time: lastTime,
              source: sourceLabel,
            })}
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Text style={styles.numeric}>
            <Text className="font-serif-medium text-[22px] leading-7 text-ink-primary">
              {formatDecimal(latest.weighIn.weightKg, 1)}
            </Text>
            <Text className="font-serif-medium text-[15px] leading-5 text-ink-secondary">
              {" kg"}
            </Text>
          </Text>
          <Icon name="forward" color={palette.inkSecondary} size={14} />
        </View>
      </Pressable>

      {actions}
    </HeroCard>
  );
};
