import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { standingOf } from "../food-day-view.ts";
import { OfflineChip } from "./food-journal-notice.tsx";

const styles = StyleSheet.create({
  figure: {
    fontVariant: ["lining-nums", "tabular-nums"],
    textShadowColor: "rgba(34, 48, 116, 0.28)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 30,
  },
  numeric: { fontVariant: ["tabular-nums"] },
});

const HeroFigure = ({ label, kcal }: { readonly label: string; readonly kcal: number }) => (
  <View
    className="items-center gap-1"
    accessible
    accessibilityLabel={`${label}: ${formatWhole(kcal)} ${m.food_kcal()}`}
  >
    <Text className="font-sans-medium text-[13px] leading-[17px] tracking-[0.26px] text-white/85">
      {label}
    </Text>
    <Text
      className="font-serif text-[64px] leading-[68px] tracking-[-1.92px] text-ink-on-haze"
      style={styles.figure}
      testID="food-day-figure"
    >
      {formatWhole(kcal)}
      <Text className="text-[24px] tracking-normal">{` ${m.food_kcal()}`}</Text>
    </Text>
  </View>
);

const goalSourceOf = (foodDay: FoodDay) =>
  foodDay.goal?.pace === null ? m.food_goal_source_start() : m.food_goal_source_expenditure();

type DayHeroProps = {
  readonly foodDay: FoodDay;
  readonly isToday: boolean;
  readonly onOpenExpenditure: () => void;
  readonly onReopen: () => void;
  readonly reopening: boolean;
  readonly offline: boolean;
};

export const DayHero = ({
  foodDay,
  isToday,
  onOpenExpenditure,
  onReopen,
  reopening,
  offline,
}: DayHeroProps) => {
  const standing = standingOf(foodDay);
  const { goal, intake, remaining } = foodDay;

  const figure = (() => {
    switch (standing) {
      case "closed":
        return <HeroFigure label={m.food_closed()} kcal={intake.calories} />;
      case "noGoal":
        return (
          <HeroFigure
            label={isToday ? m.food_eaten_today() : m.food_eaten_day()}
            kcal={intake.calories}
          />
        );
      case "over":
        return <HeroFigure label={m.food_over()} kcal={-(remaining ?? 0)} />;
      case "open":
        return (
          <HeroFigure
            label={isToday ? m.food_remaining_today() : m.food_remaining_day()}
            kcal={remaining ?? 0}
          />
        );
    }
  })();

  return (
    <View className="items-center gap-1 pt-6.5 pb-5.5" testID={`food-day-hero-${standing}`}>
      {figure}
      {standing === "closed" ? (
        <Pressable
          onPress={onReopen}
          disabled={reopening}
          accessibilityRole="button"
          accessibilityState={{ disabled: reopening }}
          testID="food-day-reopen"
          className="mt-3 active:opacity-70 disabled:opacity-60"
        >
          <Glass radius={18} className="h-9 flex-row items-center gap-2 px-4">
            <Icon name="lock" color={palette.inkOnHaze} size={14} />
            <Text
              className="font-sans-semibold text-[13px] leading-[17px] text-ink-on-haze"
              style={styles.numeric}
            >
              {goal === null
                ? m.food_reopen_without_goal()
                : m.food_reopen({ goal: formatWhole(goal.calories) })}
            </Text>
          </Glass>
        </Pressable>
      ) : goal === null ? (
        <Text
          className="font-sans text-[14px] leading-8 text-white/90"
          testID="food-day-goal-missing"
        >
          {m.food_goal_missing()}
        </Text>
      ) : (
        <Pressable
          onPress={onOpenExpenditure}
          accessibilityRole="button"
          hitSlop={6}
          testID="food-day-eaten"
          className="active:opacity-70"
        >
          <Text className="font-sans text-[14px] leading-8 text-white/90" style={styles.numeric}>
            {m.food_eaten_of({
              eaten: formatWhole(intake.calories),
              goal: formatWhole(goal.calories),
              source: goalSourceOf(foodDay),
            })}
          </Text>
        </Pressable>
      )}
      {offline ? <OfflineChip day={foodDay.day} /> : undefined}
    </View>
  );
};
