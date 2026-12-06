import { Schema } from "effect";

import { Barcode } from "./catalog-product.ts";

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
