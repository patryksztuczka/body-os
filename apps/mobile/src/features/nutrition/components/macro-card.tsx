import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { formatTenths, shareOf } from "../food-day-view.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const MacroColumn = ({
  label,
  eaten,
  target,
  testID,
}: {
  readonly label: string;
  readonly eaten: number;
  readonly target: number;
  readonly testID: string;
}) => (
  <View className="flex-1 basis-0 gap-0.75" testID={testID}>
    <Text className="font-sans text-[12px] leading-4 text-ink-secondary">{label}</Text>
    <Text
      className="font-sans-medium text-[15px] leading-5 text-ink-primary"
      style={styles.numeric}
    >
      {`${formatWhole(eaten)} `}
      <Text className="font-sans text-ink-secondary">
        {m.food_of_grams({ goal: formatWhole(target) })}
      </Text>
    </Text>
  </View>
);

export const MacroCard = ({
  foodDay,
  goal,
}: {
  readonly foodDay: FoodDay;
  readonly goal: NutritionGoal;
}) => {
  const { intake, proteinPerKilogram } = foodDay;
  const share = shareOf(intake.protein, goal.targets.protein);

  return (
    <HeroCard className="gap-3.5" testID="food-day-macros">
      <View className="gap-2">
        <View className="flex-row items-baseline justify-between">
          <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
            {m.food_protein()}
          </Text>
          <Text
            className="font-sans text-[13px] leading-7 text-ink-secondary"
            style={styles.numeric}
            testID="food-day-protein"
          >
            <Text className="font-serif-medium text-[22px] leading-7 text-ink-primary">
              {formatWhole(intake.protein)}
            </Text>
            {` ${m.food_protein_of({
              goal: formatWhole(goal.targets.protein),
              perKilogram: formatTenths(proteinPerKilogram ?? 0),
            })}`}
          </Text>
        </View>
        <View
          className="h-1.5 flex-row rounded-full bg-surface-quiet"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={m.food_protein_progress({
            eaten: formatWhole(intake.protein),
            goal: formatWhole(goal.targets.protein),
          })}
          accessibilityValue={{ min: 0, max: 100, now: share }}
        >
          <View className="h-1.5 rounded-full bg-tint-primary" style={{ width: `${share}%` }} />
        </View>
      </View>
      <View className="flex-row gap-2 border-t border-surface-divider pt-3">
        <MacroColumn
          label={m.food_carbohydrates()}
          eaten={intake.carbohydrates}
          target={goal.targets.carbohydrates}
          testID="food-day-carbohydrates"
        />
        <MacroColumn
          label={m.food_fat()}
          eaten={intake.fat}
          target={goal.targets.fat}
          testID="food-day-fat"
        />
        <MacroColumn
          label={m.food_fibre()}
          eaten={intake.fibre}
          target={goal.targets.fibre}
          testID="food-day-fibre"
        />
      </View>
    </HeroCard>
  );
};
