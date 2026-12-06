import type { FoodDay, FoodDayMeal } from "@body-os/domain/nutrition/food-day";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry } from "@body-os/domain/nutrition/food-entry";
import type { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { defaultMeal, MEALS } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

const THOUSANDS = /\B(?=(\d{3})+(?!\d))/g;

const NO_BREAK_SPACE = " ";

export const formatWhole = (value: number): string =>
  String(Math.round(Math.abs(value))).replace(THOUSANDS, NO_BREAK_SPACE);

export const formatTenths = (value: number): string =>
  String(Math.round(value * 10) / 10).replace(".", ",");

export const foodDayWithout = (foodDay: FoodDay, hidden: ReadonlyArray<FoodEntryId>): FoodDay =>
  hidden.length === 0
    ? foodDay
    : foodDayOf({
        day: foodDay.day,
        goal: foodDay.goal,
        closedAt: foodDay.closedAt,
        entries: foodDay.meals
          .flatMap((meal) => meal.entries)
          .filter((entry) => !hidden.includes(entry.id))
          .map(
            (entry) =>
              new FoodEntry({
                id: entry.id,
                day: entry.day,
                meal: entry.meal,
                eatenAt: entry.eatenAt,
                food: entry.food,
                name: entry.name,
                brand: entry.brand,
                amount: entry.amount,
                serving: entry.serving,
                nutritionBasis: entry.nutritionBasis,
                nutritionValues: entry.nutritionValues,
              }),
          ),
      });

export const mealOf = (foodDay: FoodDay, meal: Meal): FoodDayMeal | undefined =>
  foodDay.meals.find((candidate) => candidate.meal === meal);

export const mealSummary = (meal: FoodDayMeal): string =>
  [...new Set(meal.entries.map((entry) => entry.name))].join(", ");

export const hasEntries = (foodDay: FoodDay): boolean => foodDay.meals.length > 0;

export const MEAL_HOURS: Readonly<Record<Meal, { readonly from: number; readonly to: number }>> = {
  breakfast: { from: 4, to: 11 },
  lunch: { from: 11, to: 16 },
  dinner: { from: 16, to: 22 },
  snack: { from: 22, to: 4 },
};

export const mealToAdd = (foodDay: FoodDay, now: DateTime.Zoned, today: Day): Meal | undefined => {
  const from = foodDay.day === today ? MEALS.indexOf(defaultMeal(now)) : 0;
  const logged = new Set(foodDay.meals.map((meal) => meal.meal));

  return MEALS.slice(from).find((meal) => !logged.has(meal));
};

const EVENING_HOUR = 20;

export const asksToClose = (foodDay: FoodDay, now: DateTime.Zoned, today: Day): boolean =>
  foodDay.closedAt === null &&
  hasEntries(foodDay) &&
  (foodDay.day < today || DateTime.getPart(now, "hour") >= EVENING_HOUR);

export type DayStanding = "noGoal" | "closed" | "over" | "open";

export const standingOf = (foodDay: FoodDay): DayStanding => {
  if (foodDay.closedAt !== null) return "closed";

  if (foodDay.remaining === null) return "noGoal";

  return foodDay.remaining < 0 ? "over" : "open";
};

const PERCENT = 100;

export const shareOf = (value: number, target: number): number =>
  target <= 0 ? 0 : Math.min(PERCENT, Math.round((value / target) * PERCENT));
