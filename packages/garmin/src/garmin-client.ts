import { ProviderConnectionStore } from "@body-os/core/telemetry";
import type { TelemetryProviderError } from "@body-os/core/telemetry";
import type { UserId } from "@body-os/domain/identity/user";
import {
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import {
  Config,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Redacted,
  Schedule,
  Schema,
  Semaphore,
} from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import type { HttpClientResponse } from "effect/http";

import {
  DEFAULT_GARMIN_CONNECT_API_BASE_URL,
  exchangeOAuth2Token,
  executeWithTimeout,
  GARMIN_USER_AGENT,
  parseRetryAfterSeconds,
  readResponseText,
} from "./garmin-auth.ts";
import { isOAuth2TokenExpired } from "./garmin-credentials.ts";
import type { GarminCredentials } from "./garmin-credentials.ts";
import { GarminRequestRejectedError, GarminResponseUnreadableError } from "./garmin.errors.ts";
import { decryptGarminCredentials, encryptGarminCredentials } from "./token-cipher.ts";

const DEFAULT_REQUEST_TIMEOUT: Duration.Input = "15 seconds";

const GARMIN_DI_BACKEND_HEADER = "connectapi.garmin.com";

const TRANSIENT_RETRIES = 2;

const TRANSIENT_BACKOFF: Duration.Input = "250 millis";

const MAX_RETRY_AFTER_SECONDS = 5;

const REFRESH_POLL: Duration.Input = "200 millis";

const REFRESH_POLLS = 100;

const REJECTION_DETAILS_MAX_LENGTH = 300;

export interface GarminProviderOptions {
  readonly encryptionKey: Redacted.Redacted<string>;
  readonly consumerKey: string;
  readonly consumerSecret: Redacted.Redacted<string>;
  readonly connectApiBaseUrl?: URL | undefined;
  readonly requestTimeout?: Duration.Input | undefined;
}

export type GarminClientError =
  | TelemetryProviderError
  | GarminRequestRejectedError
  | GarminResponseUnreadableError;

type OnForbidden = "expireConnection" | "reject";

interface GarminRequest {
  readonly operation: string;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly path: string;
  readonly query?: Readonly<Record<string, string>> | undefined;
  readonly body?: object | undefined;
}

export interface GarminSession {
  readonly readJson: <A, I>(
    request: GarminRequest,
    schema: Schema.Codec<A, I>,
  ) => Effect.Effect<A | null, GarminClientError>;
  readonly readBytes: (
    request: GarminRequest,
  ) => Effect.Effect<Uint8Array | null, GarminClientError>;
  readonly send: (request: GarminRequest) => Effect.Effect<void, GarminClientError>;
}

interface GarminClientApi {
  readonly openSession: (
    userId: UserId,
    onForbidden: OnForbidden,
  ) => Effect.Effect<GarminSession, TelemetryProviderError>;
}

const refreshLocks = new Map<UserId, Semaphore.Semaphore>();

const refreshLockOf = (userId: UserId) => {
  const lock = refreshLocks.get(userId) ?? Semaphore.makeUnsafe(1);

  refreshLocks.set(userId, lock);

  return lock;
};

const isTransient = Predicate.or(
  Predicate.isTagged("TelemetryProviderRateLimitedError"),
  Predicate.isTagged("TelemetryProviderUnavailableError"),
);

const transientSchedule = Schedule.exponential(TRANSIENT_BACKOFF).pipe(
  Schedule.setInputType<GarminClientError>(),
  Schedule.modifyDelay(({ duration, input }) =>
    Effect.succeed(
      Predicate.isTagged(input, "TelemetryProviderRateLimitedError") &&
        input.retryAfterSeconds !== null
        ? Duration.max(
            duration,
            Duration.seconds(Math.min(input.retryAfterSeconds, MAX_RETRY_AFTER_SECONDS)),
          )
        : duration,
    ),
  ),
);

const hasNoContent = ({ method }: GarminRequest, status: number) =>
  status === 204 || (status === 404 && (method === "GET" || method === "DELETE"));

const isRepeatable = ({ method }: GarminRequest) => method !== "POST";

const makeGarminClient = Effect.fnUntraced(function* (options: GarminProviderOptions) {
  const client = yield* HttpClient.HttpClient;
  const connectionStore = yield* ProviderConnectionStore;
  const connectApiBaseUrl = options.connectApiBaseUrl ?? DEFAULT_GARMIN_CONNECT_API_BASE_URL;
  const requestTimeout = options.requestTimeout ?? DEFAULT_REQUEST_TIMEOUT;

  const markExpired = (userId: UserId) =>
    Effect.gen(function* () {
      yield* connectionStore.updateStatus(userId, "garmin", "expired", yield* DateTime.now);
    });

  const persistCredentials = (userId: UserId, credentials: GarminCredentials) =>
    Effect.gen(function* () {
      const encrypted = yield* encryptGarminCredentials(
        credentials,
        options.encryptionKey,
        userId,
        "garmin",
      );

      yield* connectionStore.upsert({
        userId,
        provider: "garmin",
        encryptedCredentials: encrypted.encryptedCredentials,
        encryptionIv: encrypted.encryptionIv,
        keyVersion: encrypted.keyVersion,
        status: "active",
        expiresAt: credentials.oauth2.expiresAt,
        now: yield* DateTime.now,
      });
    });

  const loadCredentials = (
    userId: UserId,
  ): Effect.Effect<GarminCredentials, TelemetryProviderError> =>
    Effect.gen(function* () {
      const stored = yield* connectionStore.findByUserAndProvider(userId, "garmin");

      if (Option.isNone(stored)) {
        return yield* new TelemetryProviderConnectionNotFoundError({ userId, provider: "garmin" });
      }

      if (stored.value.status === "revoked") {
        return yield* new TelemetryProviderAuthError({
          provider: "garmin",
          reason: "Garmin provider connection has been revoked",
        });
      }

      return yield* decryptGarminCredentials(
        stored.value.encryptedCredentials,
        stored.value.encryptionIv,
        options.encryptionKey,
        userId,
        "garmin",
      );
    });

  const exchangeUnlessRefreshed = (
    userId: UserId,
    refusedToken: string,
  ): Effect.Effect<GarminCredentials, TelemetryProviderError> =>
    Effect.gen(function* () {
      const stored = yield* loadCredentials(userId);

      if (
        stored.oauth2.accessToken !== refusedToken &&
        !isOAuth2TokenExpired(stored, yield* DateTime.now)
      ) {
        return stored;
      }

      const oauth2 = yield* exchangeOAuth2Token(client, stored.oauth1, {
        consumerKey: options.consumerKey,
        consumerSecret: options.consumerSecret,
        connectApiBaseUrl,
        requestTimeout,
      }).pipe(Effect.tapErrorTag("TelemetryProviderAuthError", () => markExpired(userId)));

      const refreshed = { oauth1: stored.oauth1, oauth2 };

      yield* persistCredentials(userId, refreshed);

      return refreshed;
    });

  const refreshCredentials = (
    userId: UserId,
    refusedToken: string,
  ): Effect.Effect<GarminCredentials, TelemetryProviderError> =>
    Effect.suspend(() =>
      Semaphore.withPermitsIfAvailable(
        refreshLockOf(userId),
        1,
      )(exchangeUnlessRefreshed(userId, refusedToken)),
    ).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.retry({
        times: REFRESH_POLLS,
        schedule: Schedule.spaced(REFRESH_POLL),
        while: Predicate.isTagged("NoSuchElementError"),
      }),
      Effect.catchTag("NoSuchElementError", () =>
        Effect.suspend(() => {
          refreshLocks.delete(userId);

          return exchangeUnlessRefreshed(userId, refusedToken);
        }),
      ),
    );

  const rejectedBy = (
    { operation }: GarminRequest,
    response: HttpClientResponse.HttpClientResponse,
  ) =>
    readResponseText(response, operation).pipe(
      Effect.flatMap((text) =>
        Effect.fail(
          new GarminRequestRejectedError({
            operation,
            status: response.status,
            details: text.trim().slice(0, REJECTION_DETAILS_MAX_LENGTH),
          }),
        ),
      ),
    );

  const openSession = (
    userId: UserId,
    onForbidden: OnForbidden,
  ): Effect.Effect<GarminSession, TelemetryProviderError> =>
    Effect.gen(function* () {
      const stored = yield* loadCredentials(userId);

      let credentials = isOAuth2TokenExpired(stored, yield* DateTime.now)
        ? yield* refreshCredentials(userId, stored.oauth2.accessToken)
        : stored;

      const refreshAfter = (refusedToken: string) =>
        Effect.gen(function* () {
          if (credentials.oauth2.accessToken === refusedToken) {
            credentials = yield* refreshCredentials(userId, refusedToken);
          }
        });

      const refuse = (request: GarminRequest, status: number) =>
        markExpired(userId).pipe(
          Effect.andThen(
            Effect.fail(
              new TelemetryProviderAuthError({
                provider: "garmin",
                reason: `${request.operation} rejected with HTTP ${status}`,
              }),
            ),
          ),
        );

      const execute = (request: GarminRequest, accept: string, accessToken: string) => {
        const url = new URL(request.path, connectApiBaseUrl);

        for (const [name, value] of Object.entries(request.query ?? {})) {
          url.searchParams.set(name, value);
        }

        const authorized = HttpClientRequest.make(request.method)(url).pipe(
          HttpClientRequest.setHeaders({
            Authorization: `Bearer ${accessToken}`,
            Accept: accept,
            "DI-Backend": GARMIN_DI_BACKEND_HEADER,
            "User-Agent": GARMIN_USER_AGENT,
          }),
        );

        return executeWithTimeout(
          client,
          request.body === undefined
            ? authorized
            : HttpClientRequest.bodyJsonUnsafe(authorized, request.body),
          request.operation,
          requestTimeout,
        );
      };

      const exchange = <A>(
        request: GarminRequest,
        accept: string,
        read: (
          response: HttpClientResponse.HttpClientResponse,
        ) => Effect.Effect<A, GarminClientError>,
      ): Effect.Effect<A | null, GarminClientError> => {
        const attempt = (mayRefresh: boolean): Effect.Effect<A | null, GarminClientError> =>
          Effect.gen(function* () {
            const { accessToken } = credentials.oauth2;
            const response = yield* execute(request, accept, accessToken);
            const { status } = response;

            if (hasNoContent(request, status)) {
              return null;
            }

            if (status === 401 && mayRefresh) {
              yield* refreshAfter(accessToken);

              return yield* attempt(false);
            }

            if (status === 401 || (status === 403 && onForbidden === "expireConnection")) {
              return yield* refuse(request, status);
            }

            if (status === 429) {
              return yield* new TelemetryProviderRateLimitedError({
                provider: "garmin",
                retryAfterSeconds: parseRetryAfterSeconds(response),
              });
            }

            if (status >= 500) {
              return yield* new TelemetryProviderUnavailableError({
                provider: "garmin",
                operation: request.operation,
                reason: `HTTP ${status}`,
              });
            }

            if (status < 200 || status >= 300) {
              return yield* rejectedBy(request, response);
            }

            return yield* read(response);
          });

        return attempt(true).pipe(
          Effect.retry({
            times: isRepeatable(request) ? TRANSIENT_RETRIES : 0,
            schedule: transientSchedule,
            while: isTransient,
          }),
        );
      };

      return {
        readJson: <A, I>(request: GarminRequest, schema: Schema.Codec<A, I>) =>
          exchange(request, "application/json", (response) =>
            Effect.gen(function* () {
              const text = yield* readResponseText(response, request.operation);

              if (text.trim().length === 0) return null;

              return yield* Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
                Effect.mapError(
                  (cause) =>
                    new GarminResponseUnreadableError({ operation: request.operation, cause }),
                ),
              );
            }),
          ),
        readBytes: (request) =>
          exchange(request, "application/zip, application/octet-stream", (response) =>
            response.arrayBuffer.pipe(
              Effect.map((buffer) => new Uint8Array(buffer)),
              Effect.mapError(
                (error) =>
                  new TelemetryProviderUnavailableError({
                    provider: "garmin",
                    operation: request.operation,
                    reason: error.message,
                  }),
              ),
            ),
          ),
        send: (request) =>
          exchange(request, "application/json", () => Effect.void).pipe(Effect.asVoid),
      };
    });

  return GarminClient.of({ openSession });
});

export class GarminClient extends Context.Service<GarminClient, GarminClientApi>()(
  "body-os/garmin/GarminClient",
) {
  static readonly layer = (options: GarminProviderOptions) =>
    Layer.effect(this, makeGarminClient(options));
}

const nonEmptyString = (value: Option.Option<string>) =>
  Option.filter(value, (present) => present.length > 0);

const nonEmptySecret = (value: Option.Option<Redacted.Redacted<string>>) =>
  Option.filter(value, (present) => Redacted.value(present).length > 0);

export const garminProviderConfig = Effect.gen(function* () {
  return Option.all({
    encryptionKey: nonEmptySecret(
      yield* Config.option(Config.Redacted("TELEMETRY_TOKEN_ENCRYPTION_KEY")),
    ),
    consumerKey: nonEmptyString(yield* Config.option(Config.String("GARMIN_OAUTH_CONSUMER_KEY"))),
    consumerSecret: nonEmptySecret(
      yield* Config.option(Config.Redacted("GARMIN_OAUTH_CONSUMER_SECRET")),
    ),
  });
});
