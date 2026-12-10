import {
  enumerateDays,
  TelemetryCredentialError,
  TelemetryProvider,
} from "@body-os/core/telemetry";
import type {
  ProviderActivity,
  ProviderDailyTelemetry,
  TelemetryProviderError,
} from "@body-os/core/telemetry";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day, DayRange, ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import { TelemetryProviderUnavailableError } from "@body-os/domain/telemetry/telemetry.errors";
import { Effect, Layer, Match, Option } from "effect";
import { FetchHttpClient } from "effect/http";

import { GarminClient, garminProviderConfig } from "./garmin-client.ts";
import type { GarminClientError, GarminProviderOptions, GarminSession } from "./garmin-client.ts";
import {
  computePayloadHash,
  GarminActivityListPayload,
  GarminDailySummaryPayload,
  GarminHrvPayload,
  GarminSleepDataPayload,
  normalizeActivity,
  normalizeDailyTelemetry,
} from "./garmin-payloads.ts";

const GARMIN_DAY_CONCURRENCY = 2;

const GARMIN_REQUESTS_PER_DAY = 3;

const GARMIN_ACTIVITY_PAGE_SIZE = 100;

const GARMIN_MAX_ACTIVITY_PAGES = 20;

const sumTrainingLoadByDay = (
  activities: ReadonlyArray<ProviderActivity>,
): ReadonlyMap<Day, number> => {
  const totals = new Map<Day, number>();

  for (const activity of activities) {
    if (activity.trainingLoad === null) continue;

    const existing = totals.get(activity.day) ?? 0;
    totals.set(activity.day, Math.round((existing + activity.trainingLoad) * 100) / 100);
  }

  return totals;
};

const toTelemetryError = (error: GarminClientError): TelemetryProviderError =>
  Match.value(error).pipe(
    Match.tag(
      "GarminRequestRejectedError",
      ({ operation, message }) =>
        new TelemetryProviderUnavailableError({ provider: "garmin", operation, reason: message }),
    ),
    Match.tag(
      "GarminResponseUnreadableError",
      ({ operation, cause }) =>
        new TelemetryCredentialError({
          provider: "garmin",
          reason: `Failed to decode Garmin response for ${operation}`,
          cause,
        }),
    ),
    Match.orElse((providerError) => providerError),
  );

const layer = (options: GarminProviderOptions) =>
  Layer.effect(
    TelemetryProvider,
    Effect.gen(function* () {
      const garmin = yield* GarminClient;

      const readActivitiesForRange = (
        session: GarminSession,
        range: DayRange,
      ): Effect.Effect<ReadonlyArray<ProviderActivity>, GarminClientError> =>
        Effect.gen(function* () {
          const collected: Array<ProviderActivity> = [];

          for (let page = 0; page < GARMIN_MAX_ACTIVITY_PAGES; page += 1) {
            const rawPage = yield* session.readJson(
              {
                operation: "readActivities",
                method: "GET",
                path: "/activitylist-service/activities/search/activities",
                query: {
                  startDate: range.from,
                  endDate: range.to,
                  limit: String(GARMIN_ACTIVITY_PAGE_SIZE),
                  start: String(page * GARMIN_ACTIVITY_PAGE_SIZE),
                },
              },
              GarminActivityListPayload,
            );

            if (rawPage === null || rawPage.length === 0) break;

            for (const rawActivity of rawPage) {
              const normalized = normalizeActivity(rawActivity);

              if (normalized !== null) {
                collected.push(normalized);
              }
            }

            if (rawPage.length < GARMIN_ACTIVITY_PAGE_SIZE) break;
          }

          return collected;
        });

      const readDay = (
        session: GarminSession,
        day: Day,
        dailyTrainingLoad: number | null,
      ): Effect.Effect<ProviderDailyTelemetry, GarminClientError | TelemetryProviderError> =>
        Effect.gen(function* () {
          const [summary, sleep, hrv] = yield* Effect.all(
            [
              session.readJson(
                {
                  operation: "readDailySummary",
                  method: "GET",
                  path: "/usersummary-service/usersummary/daily",
                  query: { calendarDate: day },
                },
                GarminDailySummaryPayload,
              ),
              session.readJson(
                {
                  operation: "readDailySleep",
                  method: "GET",
                  path: "/wellness-service/wellness/dailySleepData",
                  query: { date: day, nonSleepBufferMinutes: "60" },
                },
                GarminSleepDataPayload,
              ),
              session.readJson(
                { operation: "readDailyHrv", method: "GET", path: `/hrv-service/hrv/${day}` },
                GarminHrvPayload,
              ),
            ],
            { concurrency: GARMIN_REQUESTS_PER_DAY },
          );

          const payloadHash = yield* computePayloadHash(
            JSON.stringify({ summary, sleep, hrv, dailyTrainingLoad }),
          );

          return normalizeDailyTelemetry({
            day,
            summary,
            sleep,
            hrv,
            dailyTrainingLoad,
            payloadHash,
          });
        });

      const readRange = Effect.fn("GarminTelemetryProvider.readRange")(function* (
        userId: UserId,
        range: DayRange,
      ) {
        const session = yield* garmin.openSession(userId, "expireConnection");
        const activities = yield* readActivitiesForRange(session, range);
        const trainingLoadByDay = sumTrainingLoadByDay(activities);

        const days = yield* Effect.forEach(
          enumerateDays(range),
          (day) => readDay(session, day, trainingLoadByDay.get(day) ?? null),
          { concurrency: GARMIN_DAY_CONCURRENCY },
        );

        return { days, activities };
      }, Effect.mapError(toTelemetryError));

      const readActivityFile = Effect.fn("GarminTelemetryProvider.readActivityFile")(function* (
        userId: UserId,
        externalActivityId: ExternalActivityId,
      ) {
        const session = yield* garmin.openSession(userId, "expireConnection");

        const file = yield* session.readBytes({
          operation: "readActivityFile",
          method: "GET",
          path: `/download-service/files/activity/${encodeURIComponent(externalActivityId)}`,
        });

        return Option.fromNullishOr(file);
      }, Effect.mapError(toTelemetryError));

      return TelemetryProvider.of({
        kind: "garmin",
        readRange,
        readActivityFile,
      });
    }),
  ).pipe(Layer.provide(GarminClient.layer(options)));

const notConfigured = (operation: string) =>
  new TelemetryProviderUnavailableError({
    provider: "garmin",
    operation,
    reason:
      "Garmin Connect is not configured: set TELEMETRY_TOKEN_ENCRYPTION_KEY, GARMIN_OAUTH_CONSUMER_KEY and GARMIN_OAUTH_CONSUMER_SECRET",
  });

const layerNotConfigured = Layer.succeed(
  TelemetryProvider,
  TelemetryProvider.of({
    kind: "garmin",
    readRange: () => Effect.fail(notConfigured("readRange")),
    readActivityFile: () => Effect.fail(notConfigured("readActivityFile")),
  }),
);

const layerConfig = Layer.unwrap(
  Effect.map(
    garminProviderConfig,
    Option.match({
      onNone: () => layerNotConfigured,
      onSome: (options) => layer(options).pipe(Layer.provide(FetchHttpClient.layer)),
    }),
  ),
);

export const GarminTelemetryProvider = { layer, layerConfig, layerNotConfigured };
