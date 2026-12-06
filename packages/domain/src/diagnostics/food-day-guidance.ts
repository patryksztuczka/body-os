import { Schema } from "effect";

import { RecentFood } from "../nutrition/recent-food.ts";
import { Day } from "../telemetry/day.ts";

export const FIRST_USE_HINT = "Zacznij od jednego posiłku. Resztę policzę sam.";

export const DAY_CLOSED_HINT = "Dzień pełny. Liczy się do wydatku.";

export const OVER_GOAL_HINT = "Jeden dzień nie zmienia tempa. Jutro ten sam cel, bez odrabiania.";

export class MealCutoff extends Schema.Class<MealCutoff, { readonly brand: unique symbol }>(
  "MealCutoff",
)({
  at: Schema.DateTimeZonedFromString,
  sleepOnsetAt: Schema.DateTimeZonedFromString,
  label: Schema.NonEmptyString,
  sampleCount: Schema.Int,
}) {}

export const FoodDayHint = Schema.TaggedUnion({
  FirstUse: { text: Schema.NonEmptyString },
  DayClosed: { text: Schema.NonEmptyString },
  OverGoal: { text: Schema.NonEmptyString, overBy: Schema.Int },
  ProteinMissing: {
    text: Schema.NonEmptyString,
    missingGrams: Schema.Int,
    foods: Schema.Array(RecentFood),
  },
});

export type FoodDayHint = typeof FoodDayHint.Type;

export class FoodDayGuidance extends Schema.Class<
  FoodDayGuidance,
  { readonly brand: unique symbol }
>("FoodDayGuidance")({
  day: Day,
  mealCutoff: Schema.NullOr(MealCutoff),
  hint: Schema.NullOr(FoodDayHint),
}) {}
