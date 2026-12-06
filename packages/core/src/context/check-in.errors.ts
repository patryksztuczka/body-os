import { Schema } from "effect";

export class CheckInStorageError extends Schema.TaggedError<
  CheckInStorageError,
  { readonly brand: unique symbol }
>()("CheckInStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}
