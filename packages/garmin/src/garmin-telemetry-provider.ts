import {
  enumerateDays,
  ProviderConnectionStore,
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
import {
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import {
  Config,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Redacted,
  Schedule,
  Schema,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import type { HttpClientResponse } from "effect/http";

import { DEFAULT_GARMIN_CONNECT_API_BASE_URL, exchangeOAuth2Token } from "./garmin-auth.ts";
import { isOAuth2TokenExpired } from "./garmin-credentials.ts";
import type { GarminCredentials } from "./garmin-credentials.ts";
import {
  computePayloadHash,
  GarminActivityListPayload,
  GarminDailySummaryPayload,
  GarminHrvPayload,
  GarminSleepDataPayload,
  normalizeActivity,
  normalizeDailyTelemetry,
} from "./garmin-payloads.ts";
import { decryptGarminCredentials, encryptGarminCredentials } from "./token-cipher.ts";

const GARMIN_DAY_CONCURRENCY = 2;

const GARMIN_ACTIVITY_PAGE_SIZE = 100;

const GARMIN_MAX_ACTIVITY_PAGES = 20;

const DEFAULT_REQUEST_TIMEOUT: Duration.Input = "15 seconds";

const GARMIN_DI_BACKEND_HEADER = "connectapi.garmin.com";

const GARMIN_USER_AGENT = "com.garmin.android.apps.connectmobile";

export interface GarminProviderOptions {
  readonly encryptionKey: Redacted.Redacted<string>;
  readonly consumerKey: string;
  readonly consumerSecret: Redacted.Redacted<string>;
  readonly connectApiBaseUrl?: URL | undefined;
  readonly requestTimeout?: Duration.Input | undefined;
}

const isTransientError = (error: TelemetryProviderError): boolean =>
  Predicate.isTagged(error, "TelemetryProviderRateLimitedError") ||
  Predicate.isTagged(error, "TelemetryProviderUnavailableError");

const parseRetryAfterSeconds = (response: HttpClientResponse.HttpClientResponse): number | null => {
  const raw = response.headers["retry-after"];

  if (raw === undefined) return null;

  const parsed = Number(raw);

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
};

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

const layer = (options: GarminProviderOptions) =>
  Layer.effect(
    TelemetryProvider,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const connectionStore = yield* ProviderConnectionStore;
      const connectApiBaseUrl = options.connectApiBaseUrl ?? DEFAULT_GARMIN_CONNECT_API_BASE_URL;
      const requestTimeout = options.requestTimeout ?? DEFAULT_REQUEST_TIMEOUT;

      const persistCredentials = (
        userId: UserId,
        credentials: GarminCredentials,
      ): Effect.Effect<void, TelemetryProviderError> =>
        Effect.gen(function* () {
          const encrypted = yield* encryptGarminCredentials(
            credentials,
            options.encryptionKey,
            userId,
            "garmin",
          );

          const now = yield* DateTime.now;

          yield* connectionStore.upsert({
            userId,
            provider: "garmin",
            encryptedCredentials: encrypted.encryptedCredentials,
            encryptionIv: encrypted.encryptionIv,
            keyVersion: encrypted.keyVersion,
            status: "active",
            expiresAt: credentials.oauth2.expiresAt,
            now,
          });
        });

      const refreshCredentials = (
        userId: UserId,
        current: GarminCredentials,
      ): Effect.Effect<GarminCredentials, TelemetryProviderError> =>
        Effect.gen(function* () {
          const refreshedOAuth2 = yield* exchangeOAuth2Token(client, current.oauth1, {
            consumerKey: options.consumerKey,
            consumerSecret: options.consumerSecret,
            connectApiBaseUrl,
            requestTimeout,
          }).pipe(
            Effect.catchTag("TelemetryProviderAuthError", (error) =>
              Effect.gen(function* () {
                const now = yield* DateTime.now;

                yield* connectionStore.updateStatus(userId, "garmin", "expired", now);

                return yield* error;
              }),
            ),
          );

          const updated: GarminCredentials = {
            oauth1: current.oauth1,
            oauth2: refreshedOAuth2,
          };

          yield* persistCredentials(userId, updated);

          return updated;
        });

      const loadActiveCredentials = (
        userId: UserId,
      ): Effect.Effect<GarminCredentials, TelemetryProviderError> =>
        Effect.gen(function* () {
          const storedOption = yield* connectionStore.findByUserAndProvider(userId, "garmin");

          if (Option.isNone(storedOption)) {
            return yield* new TelemetryProviderConnectionNotFoundError({
              userId,
              provider: "garmin",
            });
          }

          const stored = storedOption.value;

          if (stored.status === "revoked") {
            return yield* new TelemetryProviderAuthError({
              provider: "garmin",
              reason: "Garmin provider connection has been revoked",
            });
          }

          const decrypted = yield* decryptGarminCredentials(
            stored.encryptedCredentials,
            stored.encryptionIv,
            options.encryptionKey,
            userId,
            "garmin",
          );

          const now = yield* DateTime.now;

          if (isOAuth2TokenExpired(decrypted, now)) {
            return yield* refreshCredentials(userId, decrypted);
          }

          return decrypted;
        });

      const executeAuthorizedGet = (
        url: URL,
        accessToken: string,
        operation: string,
        accept: string,
      ): Effect.Effect<HttpClientResponse.HttpClientResponse, TelemetryProviderError> => {
        const request = HttpClientRequest.get(url).pipe(
          HttpClientRequest.setHeaders({
            Authorization: `Bearer ${accessToken}`,
            Accept: accept,
            "DI-Backend": GARMIN_DI_BACKEND_HEADER,
            "User-Agent": GARMIN_USER_AGENT,
          }),
        );

        return client.execute(request).pipe(
          Effect.timeout(requestTimeout),
          Effect.mapError(
            (error) =>
              new TelemetryProviderUnavailableError({
                provider: "garmin",
                operation,
                reason: error.message,
              }),
          ),
        );
      };

      const fetchOptional = <A>(
        userId: UserId,
        credentialsRef: { current: GarminCredentials },
        url: URL,
        operation: string,
        accept: string,
        read: (
          response: HttpClientResponse.HttpClientResponse,
        ) => Effect.Effect<A | null, TelemetryProviderError>,
      ): Effect.Effect<A | null, TelemetryProviderError> => {
        const attempt = (
          allowAuthRetry: boolean,
        ): Effect.Effect<A | null, TelemetryProviderError> =>
          Effect.gen(function* () {
            const response = yield* executeAuthorizedGet(
              url,
              credentialsRef.current.oauth2.accessToken,
              operation,
              accept,
            );

            if (response.status === 204 || response.status === 404) {
              return null;
            }

            if (response.status === 401 && allowAuthRetry) {
              credentialsRef.current = yield* refreshCredentials(userId, credentialsRef.current);

              return yield* attempt(false);
            }

            if (response.status === 401 || response.status === 403) {
              const now = yield* DateTime.now;
              yield* connectionStore.updateStatus(userId, "garmin", "expired", now);

              return yield* new TelemetryProviderAuthError({
                provider: "garmin",
                reason: `${operation} rejected with HTTP ${response.status}`,
              });
            }

            if (response.status === 429) {
              return yield* new TelemetryProviderRateLimitedError({
                provider: "garmin",
                retryAfterSeconds: parseRetryAfterSeconds(response),
              });
            }

            if (response.status < 200 || response.status >= 300) {
              return yield* new TelemetryProviderUnavailableError({
                provider: "garmin",
                operation,
                reason: `HTTP ${response.status}`,
              });
            }

            return yield* read(response);
          });

        return attempt(true).pipe(
          Effect.retry({
            times: 2,
            schedule: Schedule.exponential("250 millis"),
            while: isTransientError,
          }),
        );
      };

      const fetchOptionalJson = <A, E>(
        userId: UserId,
        credentialsRef: { current: GarminCredentials },
        url: URL,
        schema: Schema.Codec<A, E>,
        operation: string,
      ): Effect.Effect<A | null, TelemetryProviderError> =>
        fetchOptional(userId, credentialsRef, url, operation, "application/json", (response) =>
          Effect.gen(function* () {
            const bodyText = yield* response.text.pipe(
              Effect.mapError(
                (error) =>
                  new TelemetryProviderUnavailableError({
                    provider: "garmin",
                    operation,
                    reason: error.message,
                  }),
              ),
            );

            if (bodyText.trim().length === 0) return null;

            return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(bodyText).pipe(
              Effect.mapError(
                (cause) =>
                  new TelemetryCredentialError({
                    provider: "garmin",
                    reason: `Failed to decode Garmin response for ${operation}`,
                    cause,
                  }),
              ),
            );
          }),
        );

      const readActivitiesForRange = (
        userId: UserId,
        credentialsRef: { current: GarminCredentials },
        range: DayRange,
      ): Effect.Effect<ReadonlyArray<ProviderActivity>, TelemetryProviderError> =>
        Effect.gen(function* () {
          const collected: Array<ProviderActivity> = [];

          for (let page = 0; page < GARMIN_MAX_ACTIVITY_PAGES; page += 1) {
            const url = new URL(
              "/activitylist-service/activities/search/activities",
              connectApiBaseUrl,
            );

            url.searchParams.set("startDate", range.from);
            url.searchParams.set("endDate", range.to);
            url.searchParams.set("limit", String(GARMIN_ACTIVITY_PAGE_SIZE));
            url.searchParams.set("start", String(page * GARMIN_ACTIVITY_PAGE_SIZE));

            const rawPage = yield* fetchOptionalJson(
              userId,
              credentialsRef,
              url,
              GarminActivityListPayload,
              "readActivities",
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
        userId: UserId,
        credentialsRef: { current: GarminCredentials },
        day: Day,
        dailyTrainingLoad: number | null,
      ): Effect.Effect<ProviderDailyTelemetry, TelemetryProviderError> =>
        Effect.gen(function* () {
          const summaryUrl = new URL("/usersummary-service/usersummary/daily", connectApiBaseUrl);
          summaryUrl.searchParams.set("calendarDate", day);

          const sleepUrl = new URL("/wellness-service/wellness/dailySleepData", connectApiBaseUrl);
          sleepUrl.searchParams.set("date", day);
          sleepUrl.searchParams.set("nonSleepBufferMinutes", "60");

          const hrvUrl = new URL(`/hrv-service/hrv/${day}`, connectApiBaseUrl);

          const [summary, sleep, hrv] = yield* Effect.all(
            [
              fetchOptionalJson(
                userId,
                credentialsRef,
                summaryUrl,
                GarminDailySummaryPayload,
                "readDailySummary",
              ),
              fetchOptionalJson(
                userId,
                credentialsRef,
                sleepUrl,
                GarminSleepDataPayload,
                "readDailySleep",
              ),
              fetchOptionalJson(userId, credentialsRef, hrvUrl, GarminHrvPayload, "readDailyHrv"),
            ],
            { concurrency: 3 },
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
        const credentials = yield* loadActiveCredentials(userId);
        const credentialsRef = { current: credentials };

        const activities = yield* readActivitiesForRange(userId, credentialsRef, range);
        const trainingLoadByDay = sumTrainingLoadByDay(activities);
        const daysList = enumerateDays(range);

        const days = yield* Effect.forEach(
          daysList,
          (day) => readDay(userId, credentialsRef, day, trainingLoadByDay.get(day) ?? null),
          { concurrency: GARMIN_DAY_CONCURRENCY },
        );

        return { days, activities };
      });

      const readActivityFile = Effect.fn("GarminTelemetryProvider.readActivityFile")(function* (
        userId: UserId,
        externalActivityId: ExternalActivityId,
      ) {
        const credentials = yield* loadActiveCredentials(userId);

        const url = new URL(
          `/download-service/files/activity/${encodeURIComponent(externalActivityId)}`,
          connectApiBaseUrl,
        );

        const file = yield* fetchOptional(
          userId,
          { current: credentials },
          url,
          "readActivityFile",
          "application/zip, application/octet-stream",
          (response) =>
            response.arrayBuffer.pipe(
              Effect.map((buffer) => new Uint8Array(buffer)),
              Effect.mapError(
                (error) =>
                  new TelemetryProviderUnavailableError({
                    provider: "garmin",
                    operation: "readActivityFile",
                    reason: error.message,
                  }),
              ),
            ),
        );

        return Option.fromNullishOr(file);
      });

      return TelemetryProvider.of({
        kind: "garmin",
        readRange,
        readActivityFile,
      });
    }),
  );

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

const nonEmptyString = (value: Option.Option<string>) =>
  Option.filter(value, (present) => present.length > 0);

const nonEmptySecret = (value: Option.Option<Redacted.Redacted<string>>) =>
  Option.filter(value, (present) => Redacted.value(present).length > 0);

const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const encryptionKey = nonEmptySecret(
      yield* Config.option(Config.Redacted("TELEMETRY_TOKEN_ENCRYPTION_KEY")),
    );

    const consumerKey = nonEmptyString(
      yield* Config.option(Config.String("GARMIN_OAUTH_CONSUMER_KEY")),
    );

    const consumerSecret = nonEmptySecret(
      yield* Config.option(Config.Redacted("GARMIN_OAUTH_CONSUMER_SECRET")),
    );

    if (
      Option.isNone(encryptionKey) ||
      Option.isNone(consumerKey) ||
      Option.isNone(consumerSecret)
    ) {
      return layerNotConfigured;
    }

    return layer({
      encryptionKey: encryptionKey.value,
      consumerKey: consumerKey.value,
      consumerSecret: consumerSecret.value,
    }).pipe(Layer.provide(FetchHttpClient.layer));
  }),
);

export const GarminTelemetryProvider = { layer, layerConfig, layerNotConfigured };
