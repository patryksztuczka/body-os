import { Schema } from "effect";

export class DiagnosticsUnavailableError extends Schema.TaggedError<
  DiagnosticsUnavailableError,
  { readonly brand: unique symbol }
>()("DiagnosticsUnavailableError", { reason: Schema.String }) {}
