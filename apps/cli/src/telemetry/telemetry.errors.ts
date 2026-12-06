import { Runtime, Schema } from "effect";

export class TelemetryCommandFailedError extends Schema.TaggedError<
  TelemetryCommandFailedError,
  { readonly brand: unique symbol }
>()("TelemetryCommandFailedError", { reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;

  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return this.reason;
  }
}
