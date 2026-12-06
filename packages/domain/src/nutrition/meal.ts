import { DateTime, Schema } from "effect";

export const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;

export const Meal = Schema.Literals(MEALS);

export type Meal = typeof Meal.Type;

const LUNCH_FROM_HOUR = 11;

const DINNER_FROM_HOUR = 16;

const SNACK_FROM_HOUR = 22;

const BREAKFAST_FROM_HOUR = 4;

export const defaultMeal = (eatenAt: DateTime.Zoned): Meal => {
  const { hour } = DateTime.toParts(eatenAt);

  if (hour >= BREAKFAST_FROM_HOUR && hour < LUNCH_FROM_HOUR) {
    return "breakfast";
  }

  if (hour >= LUNCH_FROM_HOUR && hour < DINNER_FROM_HOUR) {
    return "lunch";
  }

  return hour >= DINNER_FROM_HOUR && hour < SNACK_FROM_HOUR ? "dinner" : "snack";
};
