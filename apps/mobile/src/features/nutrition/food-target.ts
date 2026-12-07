import type { FoodToLog } from "@body-os/client-runtime/nutrition";
import type { Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { defaultMeal } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type { Day } from "@body-os/domain/telemetry/day";
import { Data } from "effect";
import type { DateTime } from "effect";

import { clockOf, eatenAtOn } from "./clock.ts";
import type { Clock } from "./clock.ts";
import { mealOf } from "./food-day-view.ts";
import type { MealTarget } from "./food-flows.ts";

export type FoodTarget = Data.TaggedEnum<{
  Meal: { readonly day: Day; readonly meal: Meal; readonly clock: Clock | undefined };
  Ingredient: {};
}>;

export const FoodTarget = Data.taggedEnum<FoodTarget>();

export type MealFoodTarget = Data.TaggedEnum.Value<FoodTarget, "Meal">;

export type PickedFood = {
  readonly food: FoodReference;
  readonly name: ProductName;
  readonly brand: Brand | null;
  readonly amount: number;
  readonly serving: LoggedServing | null;
  readonly nutritionBasis: NutritionBasis;
  readonly nutritionValues: NutritionValues;
};

export const mealTargetOf = ({ day, meal }: MealTarget): FoodTarget =>
  FoodTarget.Meal({ day, meal, clock: undefined });

const TYPICAL_HOUR: Readonly<Record<Meal, number>> = {
  breakfast: 8,
  lunch: 13,
  dinner: 19,
  snack: 22,
};

const isLater = (left: Clock, right: Clock) =>
  left.hours * 60 + left.minutes > right.hours * 60 + right.minutes;

export const clockFor = (
  target: MealFoodTarget,
  foodDay: FoodDay | undefined,
  now: DateTime.Zoned,
  today: Day,
): Clock => {
  if (target.clock !== undefined) return target.clock;

  const logged = foodDay === undefined ? undefined : mealOf(foodDay, target.meal);

  if (logged !== undefined) return clockOf(logged.eatenAt);

  const typical = { hours: TYPICAL_HOUR[target.meal], minutes: 0 };

  if (target.day !== today) return typical;

  const current = clockOf(now);

  return defaultMeal(now) === target.meal || isLater(typical, current) ? current : typical;
};

export const toLog = (target: MealFoodTarget, clock: Clock, picked: PickedFood): FoodToLog => ({
  food: picked.food,
  amount: picked.amount,
  serving: picked.serving,
  meal: target.meal,
  eatenAt: eatenAtOn(target.day, clock),
});
