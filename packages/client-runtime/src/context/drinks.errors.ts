import { Schema } from "effect";

export class DrinksUnavailableError extends Schema.TaggedError<
  DrinksUnavailableError,
  { readonly brand: unique symbol }
>()("DrinksUnavailableError", { reason: Schema.String }) {}
