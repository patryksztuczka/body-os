import { energyBalance as energyBalanceAtom } from "@body-os/client-runtime/diagnostics";
import { foodDay as foodDayAtom } from "@body-os/client-runtime/nutrition";
import type { NutritionGoal, Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { SkeletonLine } from "../../../shared/ui/skeleton-line.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { nextDay } from "../calendar.ts";
import { perKilogramText } from "../energy-balance-view.ts";
import { formatTenths } from "../food-day-view.ts";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const statusLabelOf = (goal: NutritionGoal | null): string => {
  if (goal === null) return m.account_goal_unset();

  const pace: Pace | null = goal.pace;

  switch (pace) {
    case null:
      return m.expenditure_starting_title();
    case 0:
      return m.expenditure_pace_maintain();
    case -0.25:
      return m.account_goal_pace_quarter();
    case -0.5:
      return m.account_goal_pace_half();
  }
};

const differsFrom = (todayGoal: NutritionGoal, tomorrowGoal: NutritionGoal): boolean =>
  tomorrowGoal.calories !== todayGoal.calories ||
  tomorrowGoal.proteinPerKilogram !== todayGoal.proteinPerKilogram ||
  tomorrowGoal.referenceWeight !== todayGoal.referenceWeight;

const CardHeading = ({ status }: { readonly status: string }) => (
  <View className="flex-row items-baseline justify-between gap-3">
    <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
      {m.account_goal_title()}
    </Text>
    <Text
      className="font-sans text-[13px] leading-[17px] text-ink-secondary"
      testID="account-goal-status"
    >
      {status}
    </Text>
  </View>
);

type NutritionGoalAccountCardProps = {
  readonly onRevise: () => void;
};

export const NutritionGoalAccountCard = ({ onRevise }: NutritionGoalAccountCardProps) => {
  const [today] = useState(() => dayOf(localNow()));
  const tomorrow = nextDay(today);
  const todayResult = useAtomValue(foodDayAtom(today));
  const tomorrowResult = useAtomValue(foodDayAtom(tomorrow));
  const refreshToday = useAtomRefresh(foodDayAtom(today));
  const refreshTomorrow = useAtomRefresh(foodDayAtom(tomorrow));
  const refreshBalance = useAtomRefresh(energyBalanceAtom(today));

  useAtomValue(energyBalanceAtom(today));

  const retry = () => {
    refreshToday();
    refreshTomorrow();
    refreshBalance();
  };

  return AsyncResult.match(todayResult, {
    onInitial: () => (
      <Card className="gap-3.5" testID="account-goal-card">
        <View
          className="gap-3"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={m.account_goal_loading()}
          testID="account-goal-skeleton"
        >
          <SkeletonLine variant="body" width="42%" />
          <SkeletonLine variant="title" width="56%" />
          <SkeletonLine variant="caption" width="78%" />
        </View>
      </Card>
    ),
    onFailure: ({ cause }) => (
      <Card className="gap-3.5" testID="account-goal-card">
        <CardHeading status={m.account_goal_unset()} />
        <Typography variant="caption" testID="account-goal-failure">
          {m.account_goal_unavailable({ reason: failureReason(cause) })}
        </Typography>
        <View className="flex-row">
          <QuietButton label={m.food_retry()} onPress={retry} testID="account-goal-retry" />
        </View>
      </Card>
    ),
    onSuccess: ({ value }) => {
      const todayGoal = value.goal;

      const tomorrowGoal = AsyncResult.isSuccess(tomorrowResult) ? tomorrowResult.value.goal : null;

      const showTomorrow =
        todayGoal !== null && tomorrowGoal !== null && differsFrom(todayGoal, tomorrowGoal);

      return (
        <Card className="gap-3.5" testID="account-goal-card">
          <CardHeading status={statusLabelOf(todayGoal)} />
          {todayGoal === null ? (
            <View className="gap-3.5 border-t border-surface-divider pt-3.5">
              <Typography variant="body" className="text-ink-secondary" testID="account-goal-empty">
                {m.account_goal_empty()}
              </Typography>
              <PrimaryButton
                label={m.expenditure_set_goal()}
                onPress={onRevise}
                testID="account-revise-goal"
              />
            </View>
          ) : (
            <View className="gap-3.5 border-t border-surface-divider pt-3.5">
              <View className="flex-row items-end justify-between gap-3">
                <View className="gap-0.5">
                  <View className="flex-row items-baseline gap-1.5">
                    <Text
                      className="font-serif-medium text-[34px] leading-[38px] tracking-[-0.68px] text-ink-primary"
                      style={styles.numeric}
                      testID="account-goal-calories"
                    >
                      {formatWhole(todayGoal.calories)}
                    </Text>
                    <Text className="font-sans-medium text-[14px] leading-[18px] text-ink-secondary">
                      {m.food_kcal()}
                    </Text>
                  </View>
                  <Text
                    className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                    style={styles.numeric}
                    testID="account-goal-weight"
                  >
                    {m.account_goal_reference_weight({
                      weight: formatTenths(todayGoal.referenceWeight),
                    })}
                  </Text>
                </View>
                <View className="items-end gap-0.5 pb-1">
                  <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
                    {m.food_protein()}
                  </Text>
                  <Text
                    className="font-sans-semibold text-[15px] leading-5 text-ink-primary"
                    style={styles.numeric}
                    testID="account-goal-protein"
                  >
                    {m.expenditure_protein_grams({
                      grams: formatWhole(todayGoal.targets.protein),
                    })}
                    <Text className="font-sans text-ink-secondary">
                      {m.expenditure_protein_per_kilogram({
                        perKilogram: perKilogramText(todayGoal.proteinPerKilogram),
                      })}
                    </Text>
                  </Text>
                </View>
              </View>
              <Text
                className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                style={styles.numeric}
                testID="account-goal-macros"
              >
                {m.account_goal_macros_summary({
                  carbs: formatWhole(todayGoal.targets.carbohydrates),
                  fat: formatWhole(todayGoal.targets.fat),
                  fibre: formatWhole(todayGoal.targets.fibre),
                })}
              </Text>
              {showTomorrow ? (
                <Text
                  className="font-sans-medium text-[13px] leading-[17px] text-tint-primary"
                  style={styles.numeric}
                  testID="account-goal-tomorrow"
                >
                  {m.account_goal_tomorrow_scheduled({
                    kcal: formatWhole(tomorrowGoal.calories),
                  })}
                </Text>
              ) : undefined}
              <Pressable
                onPress={onRevise}
                hitSlop={4}
                accessibilityRole="button"
                testID="account-revise-goal"
                className="min-h-11 items-center justify-center rounded-full bg-tint-soft px-5 py-2.5 active:opacity-70"
              >
                <Text className="font-sans-semibold text-[15px] leading-5 text-tint-primary">
                  {m.account_goal_revise()}
                </Text>
              </Pressable>
            </View>
          )}
        </Card>
      );
    },
  });
};
