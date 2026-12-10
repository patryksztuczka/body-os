import { Schema } from "effect";

export class GarminRequestRejectedError extends Schema.TaggedError<
  GarminRequestRejectedError,
  { readonly brand: unique symbol }
>()("GarminRequestRejectedError", {
  operation: Schema.String,
  status: Schema.Int,
  details: Schema.String,
}) {
  override get message(): string {
    return this.details.length === 0
      ? `HTTP ${this.status}`
      : `HTTP ${this.status}: ${this.details}`;
  }
}

export class GarminResponseUnreadableError extends Schema.TaggedError<
  GarminResponseUnreadableError,
  { readonly brand: unique symbol }
>()("GarminResponseUnreadableError", { operation: Schema.String, cause: Schema.Defect() }) {}
