import { Schema } from "effect";

export class TrainingUnavailableError extends Schema.TaggedError<
  TrainingUnavailableError,
  { readonly brand: unique symbol }
>()("TrainingUnavailableError", { reason: Schema.String }) {}
