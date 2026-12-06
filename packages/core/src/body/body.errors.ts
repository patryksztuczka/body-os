import { Schema } from "effect";

export class BodyStorageError extends Schema.TaggedError<
  BodyStorageError,
  { readonly brand: unique symbol }
>()("BodyStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
