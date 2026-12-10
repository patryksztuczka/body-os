import { Schema } from "effect";

export class TelemetryUnavailableError extends Schema.TaggedError<
  TelemetryUnavailableError,
  { readonly brand: unique symbol }
>()("TelemetryUnavailableError", { reason: Schema.String }) {}
