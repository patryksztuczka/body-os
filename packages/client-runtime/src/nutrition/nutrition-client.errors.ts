import { Schema } from "effect";

export class NutritionUnavailableError extends Schema.TaggedError<
  NutritionUnavailableError,
  { readonly brand: unique symbol }
>()("NutritionUnavailableError", { reason: Schema.String }) {}
