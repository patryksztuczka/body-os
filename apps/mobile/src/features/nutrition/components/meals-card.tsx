import type { FoodDayMeal } from "@body-os/domain/nutrition/food-day";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { cn } from "@body-os/ui/lib/utils";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { timeOf } from "../clock.ts";
import { mealSummary } from "../food-day-view.ts";
import { addMealLabel, mealName } from "../labels.ts";
import { AddRow } from "./add-row.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const MealRow = ({
  meal,
  first,
  onPress,
}: {
  readonly meal: FoodDayMeal;
  readonly first: boolean;
  readonly onPress: () => void;
}) => (
  <Pressable
    className={cn(
      "flex-row items-center gap-3.5 py-3 active:opacity-70",
      first ? undefined : "border-t border-surface-divider",
    )}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={m.food_meal_open({
      meal: mealName[meal.meal](),
      time: timeOf(meal.eatenAt),
      kcal: formatWhole(meal.intake.calories),
    })}
    testID={`food-day-meal-${meal.meal}`}
  >
    <Text
      className="w-11 shrink-0 font-sans-medium text-[13px] leading-[17px] text-ink-secondary"
      style={styles.numeric}
    >
      {timeOf(meal.eatenAt)}
    </Text>
    <View className="flex-1 gap-0.5">
      <Text className="font-sans-semibold text-[16px] leading-[21px] text-ink-primary">
        {mealName[meal.meal]()}
      </Text>
      <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary" numberOfLines={1}>
        {mealSummary(meal)}
      </Text>
    </View>
    <Text
      className="w-16 shrink-0 text-right font-sans-medium text-[15px] leading-5 text-ink-primary"
      style={styles.numeric}
    >
      {formatWhole(meal.intake.calories)}
    </Text>
  </Pressable>
);

type MealsCardProps = {
  readonly meals: ReadonlyArray<FoodDayMeal>;
  readonly mealToAdd: Meal | undefined;
  readonly addHint: string;
  readonly onOpenMeal: (meal: Meal) => void;
  readonly onAdd: (meal: Meal) => void;
};

export const MealsCard = ({ meals, mealToAdd, addHint, onOpenMeal, onAdd }: MealsCardProps) => (
  <Card
    className={cn("gap-0 px-5", meals.length === 0 ? "py-4" : "pt-1.5 pb-2")}
    testID="food-day-meals"
  >
    {meals.map((meal, index) => (
      <MealRow
        key={meal.meal}
        meal={meal}
        first={index === 0}
        onPress={() => onOpenMeal(meal.meal)}
      />
    ))}
    {mealToAdd === undefined ? undefined : (
      <AddRow
        label={addMealLabel[mealToAdd]()}
        hint={addHint}
        onPress={() => onAdd(mealToAdd)}
        testID={`food-day-add-${mealToAdd}`}
        className={meals.length === 0 ? undefined : "border-t border-surface-divider pt-3 pb-2.5"}
      />
    )}
  </Card>
);
