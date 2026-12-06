import { TelemetryProviderKind } from "@body-os/domain/telemetry/telemetry";
import type {
  TelemetryInvalidDayRangeError,
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { Schema } from "effect";

export class TelemetryStorageError extends Schema.TaggedError<
  TelemetryStorageError,
  { readonly brand: unique symbol }
>()("TelemetryStorageError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export class TelemetryCredentialError extends Schema.TaggedError<
  TelemetryCredentialError,
  { readonly brand: unique symbol }
>()("TelemetryCredentialError", {
  provider: TelemetryProviderKind,
  reason: Schema.String,
  cause: Schema.Defect(),
}) {}

export type TelemetryProviderError =
  | TelemetryProviderConnectionNotFoundError
  | TelemetryProviderAuthError
  | TelemetryProviderRateLimitedError
  | TelemetryProviderUnavailableError
  | TelemetryCredentialError
  | TelemetryStorageError;

export type TelemetryServiceError = TelemetryProviderError | TelemetryInvalidDayRangeError;
