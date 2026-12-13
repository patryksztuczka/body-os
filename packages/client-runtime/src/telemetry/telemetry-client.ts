import { Api } from "@body-os/domain/api";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type {
  Activity,
  DayRange,
  MetricSeries,
  SyncSummary,
} from "@body-os/domain/telemetry/telemetry";
import type {
  TelemetryDayRangeTooLongError,
  TelemetryInvalidDayRangeError,
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { Context, Effect, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TelemetryUnavailableError } from "./telemetry-client.errors.ts";

export type TelemetryClientError = TelemetryUnavailableError | UnauthorizedError;

export interface TelemetryClientApi {
  readonly getBiomarkerSeries: (
    range: DayRange,
  ) => Effect.Effect<
    MetricSeries,
    TelemetryInvalidDayRangeError | TelemetryDayRangeTooLongError | TelemetryClientError
  >;
  readonly listActivities: (
    range: DayRange,
  ) => Effect.Effect<ReadonlyArray<Activity>, TelemetryInvalidDayRangeError | TelemetryClientError>;
  readonly syncNow: Effect.Effect<
    SyncSummary,
    | TelemetryInvalidDayRangeError
    | TelemetryDayRangeTooLongError
    | TelemetryProviderConnectionNotFoundError
    | TelemetryProviderAuthError
    | TelemetryProviderRateLimitedError
    | TelemetryProviderUnavailableError
    | TelemetryClientError
  >;
}

export class TelemetryClient extends Context.Service<TelemetryClient, TelemetryClientApi>()(
  "body-os/client-runtime/telemetry/TelemetryClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new TelemetryUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const TelemetryHttpClientLayer = Layer.effect(
  TelemetryClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const getBiomarkerSeries = Effect.fn("TelemetryClient.getBiomarkerSeries")(function* (
      range: DayRange,
    ) {
      return yield* client.telemetry["body_os.get_biomarker_series"]({ query: range }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const listActivities = Effect.fn("TelemetryClient.listActivities")(function* (range: DayRange) {
      const { activities } = yield* client.telemetry["body_os.list_activities"]({
        query: range,
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return activities;
    });

    const syncNow = client.telemetry["body_os.sync_telemetry_now"]({ payload: {} }).pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TelemetryClient.syncNow"),
    );

    return TelemetryClient.of({ getBiomarkerSeries, listActivities, syncNow });
  }),
);
