import { Schema } from "effect";

export class NutritionStorageError extends Schema.TaggedError<
  NutritionStorageError,
  { readonly brand: unique symbol }
>()("NutritionStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
