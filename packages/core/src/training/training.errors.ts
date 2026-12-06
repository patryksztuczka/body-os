import { Schema } from "effect";

export class TrainingStorageError extends Schema.TaggedError<
  TrainingStorageError,
  { readonly brand: unique symbol }
>()("TrainingStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
