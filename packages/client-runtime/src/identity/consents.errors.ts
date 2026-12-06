import { Schema } from "effect";

export class ConsentsUnavailableError extends Schema.TaggedError<
  ConsentsUnavailableError,
  { readonly brand: unique symbol }
>()("ConsentsUnavailableError", { reason: Schema.String }) {}
