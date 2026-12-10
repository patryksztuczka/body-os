import { Schema } from "effect";

export class TrainingUnavailableError extends Schema.TaggedError<
  TrainingUnavailableError,
  { readonly brand: unique symbol }
>()("TrainingUnavailableError", { reason: Schema.String }) {}

export class TrainingProtocolError extends Schema.TaggedError<
  TrainingProtocolError,
  { readonly brand: unique symbol }
>()("TrainingProtocolError", { reason: Schema.String }) {}
