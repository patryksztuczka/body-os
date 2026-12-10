import { Runtime, Schema } from "effect";

export class NutritionCommandFailedError extends Schema.TaggedError<
  NutritionCommandFailedError,
  { readonly brand: unique symbol }
>()("NutritionCommandFailedError", { reason: Schema.String }) {
  override readonly [Runtime.errorExitCode] = 1;

  override readonly [Runtime.errorReported] = false;

  override get message(): string {
    return this.reason;
  }
}

export class OpenFoodFactsDumpUnreadableError extends Schema.TaggedError<
  OpenFoodFactsDumpUnreadableError,
  { readonly brand: unique symbol }
>()("OpenFoodFactsDumpUnreadableError", { path: Schema.String, cause: Schema.Defect() }) {}

export class VerifiedCatalogUnreadableError extends Schema.TaggedError<
  VerifiedCatalogUnreadableError,
  { readonly brand: unique symbol }
>()("VerifiedCatalogUnreadableError", { path: Schema.String, cause: Schema.Defect() }) {}
