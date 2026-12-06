import { Schema } from "effect";

export class AppleHealthUnavailableError extends Schema.TaggedError<
  AppleHealthUnavailableError,
  { readonly brand: unique symbol }
>()("AppleHealthUnavailableError", {}) {}

export class AppleHealthReadError extends Schema.TaggedError<
  AppleHealthReadError,
  { readonly brand: unique symbol }
>()("AppleHealthReadError", { reason: Schema.String }) {}
