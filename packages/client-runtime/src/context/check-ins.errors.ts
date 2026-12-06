import { Schema } from "effect";

export class CheckInsUnavailableError extends Schema.TaggedError<
  CheckInsUnavailableError,
  { readonly brand: unique symbol }
>()("CheckInsUnavailableError", { reason: Schema.String }) {}
