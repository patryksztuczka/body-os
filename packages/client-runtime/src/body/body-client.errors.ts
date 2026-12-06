import { Schema } from "effect";

export class BodyUnavailableError extends Schema.TaggedError<
  BodyUnavailableError,
  { readonly brand: unique symbol }
>()("BodyUnavailableError", { reason: Schema.String }) {}
