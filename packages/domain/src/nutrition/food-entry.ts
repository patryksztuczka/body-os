import { DateTime, Schema } from "effect";
import type { Array as Arr } from "effect";

import { Day } from "../telemetry/day.ts";
import { Brand, ProductName } from "./catalog-product.ts";
import { FoodReference } from "./food-reference.ts";
import { Meal } from "./meal.ts";
import { NutritionBasis, NutritionValues } from "./nutrition-values.ts";
import { Amount, ServingName } from "./serving.ts";

export const LOG_FOOD_MAX_ENTRIES = 50;

export const SERVING_COUNT_MAX = 100;

export const FoodEntryId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("FoodEntryId"));

export type FoodEntryId = typeof FoodEntryId.Type;

export const EatenAt = Schema.DateTimeZonedFromString;

export const ServingCount = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(SERVING_COUNT_MAX),
);

export class LoggedServing extends Schema.Class<LoggedServing, { readonly brand: unique symbol }>(
  "LoggedServing",
)({
  name: ServingName,
  count: ServingCount,
}) {}

export class FoodEntry extends Schema.Class<FoodEntry, { readonly foodEntry: unique symbol }>(
  "FoodEntry",
)({
  id: FoodEntryId,
  day: Day,
  meal: Meal,
  eatenAt: EatenAt,
  food: FoodReference,
  name: ProductName,
  brand: Schema.NullOr(Brand),
  amount: Amount,
  serving: Schema.NullOr(LoggedServing),
  nutritionBasis: NutritionBasis,
  nutritionValues: NutritionValues,
}) {}

export const NewFoodEntry = Schema.Struct({
  id: FoodEntryId,
  food: FoodReference,
  amount: Amount,
  serving: Schema.optional(Schema.NullOr(LoggedServing)),
  meal: Schema.optional(Meal),
  eatenAt: Schema.optional(EatenAt),
});

export type NewFoodEntry = typeof NewFoodEntry.Type;

const hasDistinctIds = (entries: ReadonlyArray<NewFoodEntry>) =>
  new Set(entries.map(({ id }) => id)).size === entries.length;

export const NewFoodEntries = Schema.NonEmptyArray(NewFoodEntry).check(
  Schema.isMaxLength(LOG_FOOD_MAX_ENTRIES),
  Schema.makeFilter(hasDistinctIds, { expected: "Food Entries with distinct ids" }),
);

export const FoodEntryChanges = Schema.Struct({
  amount: Schema.optional(Amount),
  serving: Schema.optional(Schema.NullOr(LoggedServing)),
  meal: Schema.optional(Meal),
  eatenAt: Schema.optional(EatenAt),
});

export type FoodEntryChanges = typeof FoodEntryChanges.Type;

export const foodEntryFields = (entry: FoodEntry) => ({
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
});

export const dayOfEatenAt = (eatenAt: DateTime.Zoned): Day =>
  Day.make(DateTime.formatIsoDate(eatenAt));

export const withChanges = (entry: FoodEntry, changes: FoodEntryChanges): FoodEntry => {
  const eatenAt = changes.eatenAt ?? entry.eatenAt;

  return new FoodEntry({
    ...foodEntryFields(entry),
    day: dayOfEatenAt(eatenAt),
    meal: changes.meal ?? entry.meal,
    eatenAt,
    amount: changes.amount ?? entry.amount,
    serving: changes.amount === undefined ? entry.serving : (changes.serving ?? null),
  });
};

export const movedTo = (
  mealEntries: Arr.NonEmptyReadonlyArray<FoodEntry>,
  eatenAt: DateTime.Zoned,
): ReadonlyArray<FoodEntry> => {
  const shift = eatenAt.epochMilliseconds - mealEntries[0].eatenAt.epochMilliseconds;

  return mealEntries.map(
    (entry) =>
      new FoodEntry({
        ...foodEntryFields(entry),
        eatenAt: DateTime.makeZonedUnsafe(entry.eatenAt.epochMilliseconds + shift, {
          timeZone: eatenAt.zone,
        }),
      }),
  );
};
