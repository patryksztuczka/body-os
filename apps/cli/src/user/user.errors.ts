import { Runtime, Schema } from "effect";

export class UserCommandFailedError extends Schema.TaggedError<
  UserCommandFailedError,
  { readonly brand: unique symbol }
>()("UserCommandFailedError", { reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;

  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return this.reason;
  }
}
