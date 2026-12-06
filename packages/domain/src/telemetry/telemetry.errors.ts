import { Schema } from "effect";

import { UserId } from "../identity/user.ts";
import { Day, TelemetryProviderKind } from "./telemetry.ts";

export class TelemetryInvalidDayRangeError extends Schema.TaggedError<
  TelemetryInvalidDayRangeError,
  { readonly brand: unique symbol }
>()(
  "TelemetryInvalidDayRangeError",
  {
    from: Day,
    to: Day,
  },
  { httpApiStatus: 400 },
) {}

export class TelemetryDayRangeTooLongError extends Schema.TaggedError<
  TelemetryDayRangeTooLongError,
  { readonly brand: unique symbol }
>()(
  "TelemetryDayRangeTooLongError",
  {
    from: Day,
    to: Day,
    maximumDays: Schema.Int,
  },
  { httpApiStatus: 422 },
) {}

export class TelemetryProviderConnectionNotFoundError extends Schema.TaggedError<
  TelemetryProviderConnectionNotFoundError,
  { readonly brand: unique symbol }
>()(
  "TelemetryProviderConnectionNotFoundError",
  {
    userId: UserId,
    provider: TelemetryProviderKind,
  },
  { httpApiStatus: 404 },
) {}

export class TelemetryProviderAuthError extends Schema.TaggedError<
  TelemetryProviderAuthError,
  { readonly brand: unique symbol }
>()(
  "TelemetryProviderAuthError",
  {
    provider: TelemetryProviderKind,
    reason: Schema.String,
  },
  { httpApiStatus: 401 },
) {}

export class TelemetryProviderRateLimitedError extends Schema.TaggedError<
  TelemetryProviderRateLimitedError,
  { readonly brand: unique symbol }
>()(
  "TelemetryProviderRateLimitedError",
  {
    provider: TelemetryProviderKind,
    retryAfterSeconds: Schema.NullOr(Schema.Int),
  },
  { httpApiStatus: 429 },
) {}

export class TelemetryProviderUnavailableError extends Schema.TaggedError<
  TelemetryProviderUnavailableError,
  { readonly brand: unique symbol }
>()(
  "TelemetryProviderUnavailableError",
  {
    provider: TelemetryProviderKind,
    operation: Schema.String,
    reason: Schema.String,
  },
  { httpApiStatus: 502 },
) {}
