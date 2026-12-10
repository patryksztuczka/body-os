import { Runtime, Schema } from "effect";

export class TrainingCommandFailedError extends Schema.TaggedError<
  TrainingCommandFailedError,
  { readonly brand: unique symbol }
>()("TrainingCommandFailedError", { reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;

  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return this.reason;
  }
}
