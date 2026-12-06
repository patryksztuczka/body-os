import { Schema } from "effect";

import { Barcode } from "./catalog-product.ts";
import { PersonalProductId } from "./personal-product.ts";

export class ProductNotFoundError extends Schema.TaggedError<
  ProductNotFoundError,
  { readonly brand: unique symbol }
>()("ProductNotFoundError", { barcode: Barcode }, { httpApiStatus: 404 }) {}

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
