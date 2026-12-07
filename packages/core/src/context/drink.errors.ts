import { Schema } from "effect";

export class DrinkStorageError extends Schema.TaggedError<
  DrinkStorageError,
  { readonly brand: unique symbol }
>()("DrinkStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
