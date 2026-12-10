import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { Barcode, CatalogCode } from "./catalog-product.ts";
import { EatenAt, FoodEntryId } from "./food-entry.ts";
import { RecipeId } from "./food-reference.ts";
import { Meal } from "./meal.ts";
import { PersonalProductId } from "./personal-product.ts";

export class ProductNotFoundError extends Schema.TaggedError<
  ProductNotFoundError,
  { readonly brand: unique symbol }
>()("ProductNotFoundError", { barcode: CatalogCode }, { httpApiStatus: 404 }) {}

export const InconsistentField = Schema.Literals([
  "macronutrients",
  "calories",
  "sugars",
  "saturatedFat",
]);

export type InconsistentField = typeof InconsistentField.Type;

export class NutritionValuesInconsistentError extends Schema.TaggedError<
  NutritionValuesInconsistentError,
  { readonly brand: unique symbol }
>()(
  "NutritionValuesInconsistentError",
  { field: InconsistentField, actual: Schema.Finite, expected: Schema.Finite },
  { httpApiStatus: 422 },
) {}

export class PersonalProductNotFoundError extends Schema.TaggedError<
  PersonalProductNotFoundError,
  { readonly brand: unique symbol }
>()("PersonalProductNotFoundError", { id: PersonalProductId }, { httpApiStatus: 404 }) {}

export class BarcodeTakenError extends Schema.TaggedError<
  BarcodeTakenError,
  { readonly brand: unique symbol }
>()(
  "BarcodeTakenError",
  { barcode: Barcode, personalProductId: PersonalProductId },
  { httpApiStatus: 409 },
) {}

export class FoodEntryNotFoundError extends Schema.TaggedError<
  FoodEntryNotFoundError,
  { readonly brand: unique symbol }
>()("FoodEntryNotFoundError", { id: FoodEntryId }, { httpApiStatus: 404 }) {}

export class FoodDayClosedError extends Schema.TaggedError<
  FoodDayClosedError,
  { readonly brand: unique symbol }
>()("FoodDayClosedError", { day: Day }, { httpApiStatus: 409 }) {}

export class FoodDayEmptyError extends Schema.TaggedError<
  FoodDayEmptyError,
  { readonly brand: unique symbol }
>()("FoodDayEmptyError", { day: Day }, { httpApiStatus: 422 }) {}

export class MealNotFoundError extends Schema.TaggedError<
  MealNotFoundError,
  { readonly brand: unique symbol }
>()("MealNotFoundError", { day: Day, meal: Meal }, { httpApiStatus: 404 }) {}

export class EatenAtOutsideDayError extends Schema.TaggedError<
  EatenAtOutsideDayError,
  { readonly brand: unique symbol }
>()("EatenAtOutsideDayError", { day: Day, eatenAt: EatenAt }, { httpApiStatus: 422 }) {}

export class FoodDayRangeInvalidError extends Schema.TaggedError<
  FoodDayRangeInvalidError,
  { readonly brand: unique symbol }
>()(
  "FoodDayRangeInvalidError",
  { from: Day, to: Day, maximumDays: Schema.Int },
  { httpApiStatus: 422 },
) {}

export class RecipeNotFoundError extends Schema.TaggedError<
  RecipeNotFoundError,
  { readonly brand: unique symbol }
>()("RecipeNotFoundError", { id: RecipeId }, { httpApiStatus: 404 }) {}

export class CookedWeightTooLowError extends Schema.TaggedError<
  CookedWeightTooLowError,
  { readonly brand: unique symbol }
>()(
  "CookedWeightTooLowError",
  { cookedWeight: Schema.Finite, minimum: Schema.Finite },
  { httpApiStatus: 422 },
) {}
