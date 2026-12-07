import { Schema } from "effect";

export class FoodJournalStorageError extends Schema.TaggedError<
  FoodJournalStorageError,
  { readonly brand: unique symbol }
>()("FoodJournalStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
