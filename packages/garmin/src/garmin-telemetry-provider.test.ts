import { ProviderConnectionStore, TelemetryProvider } from "@body-os/core/telemetry";
import type { EncryptedProviderConnection } from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import { Day, ExternalActivityId, ProviderConnectionId } from "@body-os/domain/telemetry/telemetry";
import { TelemetryProviderAuthError } from "@body-os/domain/telemetry/telemetry.errors";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Predicate, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";
import { TestClock } from "effect/testing";

import { connectGarminAccount } from "./garmin-auth.ts";
import type { GarminCredentials } from "./garmin-credentials.ts";
import { GarminTelemetryProvider } from "./garmin-telemetry-provider.ts";
import { decryptGarminCredentials, encryptGarminCredentials } from "./token-cipher.ts";

const alice = UserId.make("user-alice");

const encryptionKey = Redacted.make("garmin-adapter-test-encryption-key-256-bits");

const consumerKey = "test-consumer-key";

const consumerSecret = Redacted.make("test-consumer-secret");

const testOptions = {
  encryptionKey,
  consumerKey,
  consumerSecret,
  ssoBaseUrl: new URL("https://sso.garmin.test"),
  connectApiBaseUrl: new URL("https://connectapi.garmin.test"),
};

type JsonValue =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue };

const jsonResponse = (
  request: HttpClientRequest.HttpClientRequest,
  body: JsonValue,
  status: number = 200,
) =>
  HttpClientResponse.fromWeb(
    request,
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

const textResponse = (
  request: HttpClientRequest.HttpClientRequest,
  body: string,
  status: number = 200,
  headers: Record<string, string> = {},
) => HttpClientResponse.fromWeb(request, new Response(body, { status, headers }));

const makeStoredConnection = (
  credentials: GarminCredentials,
  now: DateTime.Utc,
): Effect.Effect<EncryptedProviderConnection, never> =>
  Effect.gen(function* () {
    const encrypted = yield* encryptGarminCredentials(credentials, encryptionKey, alice).pipe(
      Effect.orDie,
    );

    return {
      id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000777"),
      userId: alice,
      provider: "garmin" as const,
      encryptedCredentials: encrypted.encryptedCredentials,
      encryptionIv: encrypted.encryptionIv,
      keyVersion: encrypted.keyVersion,
      status: "active" as const,
      expiresAt: credentials.oauth2.expiresAt,
      connectedAt: now,
      updatedAt: now,
      lastSyncedAt: null,
    };
  });

const makeCredentials = (accessToken: string, expiresAtIso: string): GarminCredentials => ({
  oauth1: {
    oauthToken: "oauth1-user-token",
    oauthTokenSecret: "oauth1-user-secret",
    mfaToken: null,
    mfaExpirationTimestamp: null,
  },
  oauth2: {
    scope: "CONNECT_READ",
    jti: "jti-initial",
    tokenType: "Bearer",
    accessToken,
    refreshToken: "refresh-token-1",
    expiresAt: DateTime.makeUnsafe(expiresAtIso),
    refreshTokenExpiresAt: DateTime.makeUnsafe("2026-12-31T00:00:00.000Z"),
  },
});

const mfaPage = (csrf: string) =>
  `<html><head><title>GARMIN Authentication Application - MFA Required</title></head><form><input type="hidden" name="_csrf" value="${csrf}" /><input name="mfa-code" /></form></html>`;

const requestText = (request: HttpClientRequest.HttpClientRequest): string =>
  Predicate.isTagged(request.body, "Uint8Array") ? new TextDecoder().decode(request.body.body) : "";

const makeMfaGarmin = (expectedCode: string) => {
  const signinPosts: Array<URLSearchParams> = [];

  const verifications: Array<{
    readonly query: URLSearchParams;
    readonly form: URLSearchParams;
    readonly cookie: string | undefined;
  }> = [];

  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      if (url.pathname === "/sso/signin" && request.method === "GET") {
        return Effect.succeed(
          textResponse(
            request,
            '<form><input type="hidden" name="_csrf" value="csrf-signin" /></form>',
            200,
            { "Set-Cookie": "SESSION=signin-session; Path=/" },
          ),
        );
      }

      if (url.pathname === "/sso/signin" && request.method === "POST") {
        signinPosts.push(new URLSearchParams(requestText(request)));

        return Effect.succeed(
          textResponse(request, mfaPage("csrf-mfa-page"), 200, {
            "Set-Cookie": "MFA=mfa-session; Path=/",
          }),
        );
      }

      if (url.pathname === "/sso/verifyMFA/loginEnterMfaCode" && request.method === "POST") {
        const form = new URLSearchParams(requestText(request));
        verifications.push({
          query: url.searchParams,
          form,
          cookie: request.headers["cookie"],
        });

        return Effect.succeed(
          form.get("mfa-code") === expectedCode
            ? textResponse(
                request,
                '<html><head><title>Success</title></head><script>window.location="https://sso.garmin.test/sso/embed?ticket=ST-mfa-123-garmin";</script></html>',
              )
            : textResponse(request, mfaPage("csrf-mfa-retry")),
        );
      }

      if (url.pathname === "/oauth-service/oauth/preauthorized") {
        return Effect.succeed(
          textResponse(
            request,
            url.searchParams.get("ticket") === "ST-mfa-123-garmin"
              ? "oauth_token=oauth1-mfa-token&oauth_token_secret=oauth1-mfa-secret&mfa_token=mfa-token-1"
              : "",
            url.searchParams.get("ticket") === "ST-mfa-123-garmin" ? 200 : 401,
          ),
        );
      }

      if (url.pathname === "/oauth-service/oauth/exchange/user/2.0") {
        return Effect.succeed(
          jsonResponse(request, {
            token_type: "Bearer",
            access_token: "mfa-access-token",
            refresh_token: "mfa-refresh-token",
            expires_in: 3600,
          }),
        );
      }

      return Effect.succeed(textResponse(request, "not found", 404));
    }),
  );

  return { http, signinPosts, verifications };
};

const MockConnections = Layer.mock(ProviderConnectionStore, {
  upsert: (input) =>
    Effect.succeed({
      id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000778"),
      userId: input.userId,
      provider: input.provider,
      encryptedCredentials: input.encryptedCredentials,
      encryptionIv: input.encryptionIv,
      keyVersion: input.keyVersion,
      status: input.status,
      expiresAt: input.expiresAt,
      connectedAt: input.now,
      updatedAt: input.now,
      lastSyncedAt: null,
    }),
});

describe("GarminTelemetryProvider", () => {
  it.effect(
    "completes SSO login, exchanges OAuth1 and OAuth2 tokens, and stores them encrypted",
    () =>
      Effect.gen(function* () {
        const now = DateTime.makeUnsafe("2026-11-10T08:00:00.000Z");
        yield* TestClock.setTime(now.epochMilliseconds);

        let saved: EncryptedProviderConnection | null = null;
        const seenAuthHeaders: Array<string> = [];

        const MockHttp = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request, url) => {
            if (url.pathname === "/sso/signin" && request.method === "GET") {
              return Effect.succeed(
                textResponse(
                  request,
                  '<form><input type="hidden" name="_csrf" value="csrf-abc-123" /></form>',
                  200,
                  { "Set-Cookie": "SESSION=abc; Path=/" },
                ),
              );
            }

            if (url.pathname === "/sso/signin" && request.method === "POST") {
              return Effect.succeed(
                textResponse(
                  request,
                  '<script>window.location="https://sso.garmin.test/sso/embed?ticket=ST-998877-garmin";</script>',
                ),
              );
            }

            if (url.pathname === "/oauth-service/oauth/preauthorized") {
              const auth = request.headers["authorization"] ?? "";
              seenAuthHeaders.push(auth);

              return Effect.succeed(
                textResponse(
                  request,
                  "oauth_token=oauth1-live-token&oauth_token_secret=oauth1-live-secret",
                ),
              );
            }

            if (url.pathname === "/oauth-service/oauth/exchange/user/2.0") {
              const auth = request.headers["authorization"] ?? "";
              seenAuthHeaders.push(auth);

              return Effect.succeed(
                jsonResponse(request, {
                  scope: "CONNECT_READ",
                  jti: "jti-fresh",
                  token_type: "Bearer",
                  access_token: "fresh-access-token",
                  refresh_token: "fresh-refresh-token",
                  expires_in: 3600,
                  refresh_token_expires_in: 2592000,
                }),
              );
            }

            return Effect.succeed(textResponse(request, "not found", 404));
          }),
        );

        const MockConnections = Layer.mock(ProviderConnectionStore, {
          upsert: (input) => {
            saved = {
              id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000777"),
              userId: input.userId,
              provider: input.provider,
              encryptedCredentials: input.encryptedCredentials,
              encryptionIv: input.encryptionIv,
              keyVersion: input.keyVersion,
              status: input.status,
              expiresAt: input.expiresAt,
              connectedAt: input.now,
              updatedAt: input.now,
              lastSyncedAt: null,
            };

            return Effect.succeed(saved);
          },
        });

        const connection = yield* connectGarminAccount(
          alice,
          { email: "runner@example.com", password: Redacted.make("secret-pass") },
          testOptions,
        ).pipe(Effect.provide(Layer.mergeAll(MockHttp, MockConnections)));

        assert.strictEqual(seenAuthHeaders.length, 2);
        assert.include(seenAuthHeaders[0] ?? "", 'oauth_signature_method="HMAC-SHA1"');
        assert.include(seenAuthHeaders[1] ?? "", 'oauth_token="oauth1-live-token"');
        assert.isNotNull(saved);

        const decrypted = yield* decryptGarminCredentials(
          connection.encryptedCredentials,
          connection.encryptionIv,
          encryptionKey,
          alice,
        );

        assert.strictEqual(decrypted.oauth1.oauthToken, "oauth1-live-token");
        assert.strictEqual(decrypted.oauth2.accessToken, "fresh-access-token");
      }),
  );

  it.effect(
    "auto-refreshes an expired OAuth2 token, persists it encrypted, and normalizes daily telemetry",
    () =>
      Effect.gen(function* () {
        const now = DateTime.makeUnsafe("2026-11-10T10:00:00.000Z");
        yield* TestClock.setTime(now.epochMilliseconds);

        const expiredCredentials = makeCredentials(
          "expired-access-token",
          "2026-11-10T09:55:00.000Z",
        );

        let storedConnection = yield* makeStoredConnection(expiredCredentials, now);
        let refreshCount = 0;
        const bearerTokensUsed: Array<string> = [];

        const MockHttp = Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make((request, url) => {
            if (url.pathname === "/oauth-service/oauth/exchange/user/2.0") {
              refreshCount += 1;

              return Effect.succeed(
                jsonResponse(request, {
                  scope: "CONNECT_READ",
                  jti: "jti-refreshed",
                  token_type: "Bearer",
                  access_token: "rotated-access-token",
                  refresh_token: "rotated-refresh-token",
                  expires_in: 3600,
                }),
              );
            }

            bearerTokensUsed.push(request.headers["authorization"] ?? "");

            if (url.pathname === "/activitylist-service/activities/search/activities") {
              return Effect.succeed(
                jsonResponse(request, [
                  {
                    activityId: 55501,
                    activityName: "Morning Run",
                    activityType: { typeKey: "running" },
                    startTimeLocal: "2026-11-10 06:15:00",
                    startTimeGMT: "2026-11-10 05:15:00",
                    duration: 1800,
                    distance: 5200,
                    averageHR: 145,
                    maxHR: 162,
                    activityTrainingLoad: 95,
                    aerobicTrainingEffect: 3.1,
                    anaerobicTrainingEffect: 0.3,
                  },
                ]),
              );
            }

            if (url.pathname === "/usersummary-service/usersummary/daily") {
              return Effect.succeed(
                jsonResponse(request, {
                  totalSteps: 9120,
                  restingHeartRate: 48,
                  averageStressLevel: 23,
                  bodyBatteryHighestValue: 92,
                  bodyBatteryLowestValue: 34,
                }),
              );
            }

            if (url.pathname === "/wellness-service/wellness/dailySleepData") {
              return Effect.succeed(
                jsonResponse(request, {
                  dailySleepDTO: {
                    sleepTimeSeconds: 26400,
                    sleepStartTimestampGMT: DateTime.makeUnsafe("2026-11-09T23:00:00.000Z")
                      .epochMilliseconds,
                    sleepEndTimestampGMT: DateTime.makeUnsafe("2026-11-10T06:20:00.000Z")
                      .epochMilliseconds,
                    avgSleepStress: 12,
                    averageRespirationValue: 14.1,
                    sleepScores: { overall: { value: 84 } },
                  },
                  avgSkinTempDeviationC: -0.2,
                }),
              );
            }

            if (url.pathname === "/hrv-service/hrv/2026-11-10") {
              return Effect.succeed(
                HttpClientResponse.fromWeb(request, new Response(null, { status: 204 })),
              );
            }

            return Effect.succeed(textResponse(request, "not found", 404));
          }),
        );

        const MockConnections = Layer.mock(ProviderConnectionStore, {
          findByUserAndProvider: () => Effect.succeedSome(storedConnection),
          upsert: (input) => {
            storedConnection = {
              ...storedConnection,
              encryptedCredentials: input.encryptedCredentials,
              encryptionIv: input.encryptionIv,
              expiresAt: input.expiresAt,
              updatedAt: input.now,
              status: input.status,
            };

            return Effect.succeed(storedConnection);
          },
        });

        const ProviderLayer = GarminTelemetryProvider.layer(testOptions).pipe(
          Layer.provide(Layer.mergeAll(MockHttp, MockConnections)),
        );

        const batch = yield* Effect.gen(function* () {
          const provider = yield* TelemetryProvider;

          return yield* provider.readRange(alice, {
            from: Day.make("2026-11-10"),
            to: Day.make("2026-11-10"),
          });
        }).pipe(Effect.provide(ProviderLayer));

        assert.strictEqual(refreshCount, 1);
        assert.isTrue(bearerTokensUsed.every((header) => header === "Bearer rotated-access-token"));
        assert.strictEqual(batch.days.length, 1);
        assert.strictEqual(batch.activities.length, 1);
        assert.strictEqual(batch.days[0]?.coreMetrics.steps, 9120);
        assert.strictEqual(batch.days[0]?.coreMetrics.trainingLoad, 95);
        assert.isNull(batch.days[0]?.coreMetrics.hrvAverage);
        assert.isNotNull(batch.days[0]?.payloadHash);

        const decrypted = yield* decryptGarminCredentials(
          storedConnection.encryptedCredentials,
          storedConnection.encryptionIv,
          encryptionKey,
          alice,
        );

        assert.strictEqual(decrypted.oauth2.accessToken, "rotated-access-token");
      }),
  );

  it.effect("marks connection expired when token refresh is rejected with 401", () =>
    Effect.gen(function* () {
      const now = DateTime.makeUnsafe("2026-11-10T10:00:00.000Z");
      yield* TestClock.setTime(now.epochMilliseconds);

      const expiredCredentials = makeCredentials("stale-token", "2026-11-10T09:00:00.000Z");
      const storedConnection = yield* makeStoredConnection(expiredCredentials, now);
      let recordedStatus: string | null = null;

      const MockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) => Effect.succeed(textResponse(request, "unauthorized", 401))),
      );

      const MockConnections = Layer.mock(ProviderConnectionStore, {
        findByUserAndProvider: () => Effect.succeedSome(storedConnection),
        updateStatus: (_userId, _provider, status) => {
          recordedStatus = status;

          return Effect.void;
        },
      });

      const ProviderLayer = GarminTelemetryProvider.layer(testOptions).pipe(
        Layer.provide(Layer.mergeAll(MockHttp, MockConnections)),
      );

      const error = yield* Effect.gen(function* () {
        const provider = yield* TelemetryProvider;

        return yield* provider.readRange(alice, {
          from: Day.make("2026-11-10"),
          to: Day.make("2026-11-10"),
        });
      }).pipe(Effect.provide(ProviderLayer), Effect.flip);

      assert.strictEqual(error._tag, "TelemetryProviderAuthError");
      assert.strictEqual(recordedStatus, "expired");
    }),
  );

  it.effect("refreshes reactively on HTTP 401 and retries the Garmin endpoint once", () =>
    Effect.gen(function* () {
      const now = DateTime.makeUnsafe("2026-11-10T10:00:00.000Z");
      yield* TestClock.setTime(now.epochMilliseconds);

      const validCredentials = makeCredentials("revoked-early-token", "2026-11-10T12:00:00.000Z");
      let storedConnection = yield* makeStoredConnection(validCredentials, now);
      let exchangeCalls = 0;

      const MockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          if (url.pathname === "/oauth-service/oauth/exchange/user/2.0") {
            exchangeCalls += 1;

            return Effect.succeed(
              jsonResponse(request, {
                scope: "CONNECT_READ",
                jti: "jti-reactive",
                token_type: "Bearer",
                access_token: "fresh-after-401-token",
                refresh_token: "fresh-after-401-refresh",
                expires_in: 3600,
              }),
            );
          }

          if (request.headers["authorization"] === "Bearer revoked-early-token") {
            return Effect.succeed(textResponse(request, "expired", 401));
          }

          if (url.pathname === "/activitylist-service/activities/search/activities") {
            return Effect.succeed(jsonResponse(request, []));
          }

          if (url.pathname === "/usersummary-service/usersummary/daily") {
            return Effect.succeed(jsonResponse(request, { totalSteps: 7500 }));
          }

          return Effect.succeed(
            HttpClientResponse.fromWeb(request, new Response(null, { status: 204 })),
          );
        }),
      );

      const MockConnections = Layer.mock(ProviderConnectionStore, {
        findByUserAndProvider: () => Effect.succeedSome(storedConnection),
        upsert: (input) => {
          storedConnection = {
            ...storedConnection,
            encryptedCredentials: input.encryptedCredentials,
            encryptionIv: input.encryptionIv,
            expiresAt: input.expiresAt,
            updatedAt: input.now,
            status: input.status,
          };

          return Effect.succeed(storedConnection);
        },
      });

      const ProviderLayer = GarminTelemetryProvider.layer(testOptions).pipe(
        Layer.provide(Layer.mergeAll(MockHttp, MockConnections)),
      );

      const batch = yield* Effect.gen(function* () {
        const provider = yield* TelemetryProvider;

        return yield* provider.readRange(alice, {
          from: Day.make("2026-11-10"),
          to: Day.make("2026-11-10"),
        });
      }).pipe(Effect.provide(ProviderLayer));

      assert.strictEqual(exchangeCalls, 1);
      assert.strictEqual(batch.days[0]?.coreMetrics.steps, 7500);
    }),
  );

  it.effect("fails with TelemetryProviderConnectionNotFoundError when no connection exists", () =>
    Effect.gen(function* () {
      const MockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) => Effect.succeed(textResponse(request, "unused", 200))),
      );

      const MockConnections = Layer.mock(ProviderConnectionStore, {
        findByUserAndProvider: () => Effect.succeedNone,
      });

      const ProviderLayer = GarminTelemetryProvider.layer(testOptions).pipe(
        Layer.provide(Layer.mergeAll(MockHttp, MockConnections)),
      );

      const error = yield* Effect.gen(function* () {
        const provider = yield* TelemetryProvider;

        return yield* provider.readRange(alice, {
          from: Day.make("2026-11-10"),
          to: Day.make("2026-11-10"),
        });
      }).pipe(Effect.provide(ProviderLayer), Effect.flip);

      assert.strictEqual(error._tag, "TelemetryProviderConnectionNotFoundError");
    }),
  );

  it.effect(
    "surfaces TelemetryProviderAuthError when Garmin SSO requests MFA and no code is given",
    () =>
      Effect.gen(function* () {
        const mfa = makeMfaGarmin("123456");

        const error = yield* connectGarminAccount(
          alice,
          { email: "runner@example.com", password: Redacted.make("secret-pass") },
          testOptions,
        ).pipe(Effect.provide(Layer.mergeAll(mfa.http, MockConnections)), Effect.flip);

        assert.deepStrictEqual(
          error,
          new TelemetryProviderAuthError({
            provider: "garmin",
            reason: "Garmin account requires MFA verification",
          }),
        );
        assert.deepStrictEqual(mfa.verifications, []);
      }),
  );

  it.effect("asks for the MFA code only after Garmin's MFA page and connects with it", () =>
    Effect.gen(function* () {
      const now = DateTime.makeUnsafe("2026-11-10T08:00:00.000Z");
      yield* TestClock.setTime(now.epochMilliseconds);

      const mfa = makeMfaGarmin("123456");
      const askedAfter: Array<number> = [];

      const connection = yield* connectGarminAccount(
        alice,
        {
          email: "runner@example.com",
          password: Redacted.make("secret-pass"),
          mfaCode: Effect.sync(() => {
            askedAfter.push(mfa.signinPosts.length);

            return Redacted.make(" 123456\n");
          }),
        },
        testOptions,
      ).pipe(Effect.provide(Layer.mergeAll(mfa.http, MockConnections)));

      assert.deepStrictEqual(askedAfter, [1]);
      assert.strictEqual(mfa.verifications.length, 1);

      const verification = mfa.verifications[0];

      assert.strictEqual(verification?.query.get("id"), "gauth-widget");
      assert.strictEqual(verification?.query.get("service"), "https://sso.garmin.test/sso/embed");
      assert.strictEqual(verification?.form.get("mfa-code"), "123456");
      assert.strictEqual(verification?.form.get("embed"), "true");
      assert.strictEqual(verification?.form.get("_csrf"), "csrf-mfa-page");
      assert.strictEqual(verification?.form.get("fromPage"), "setupEnterMfaCode");
      assert.include(verification?.cookie ?? "", "SESSION=signin-session");
      assert.include(verification?.cookie ?? "", "MFA=mfa-session");

      const decrypted = yield* decryptGarminCredentials(
        connection.encryptedCredentials,
        connection.encryptionIv,
        encryptionKey,
        alice,
      );

      assert.strictEqual(decrypted.oauth1.oauthToken, "oauth1-mfa-token");
      assert.strictEqual(decrypted.oauth1.mfaToken, "mfa-token-1");
      assert.strictEqual(decrypted.oauth2.accessToken, "mfa-access-token");
    }),
  );

  it.effect("fails with TelemetryProviderAuthError when Garmin rejects the MFA code", () =>
    Effect.gen(function* () {
      const mfa = makeMfaGarmin("123456");

      const error = yield* connectGarminAccount(
        alice,
        {
          email: "runner@example.com",
          password: Redacted.make("secret-pass"),
          mfaCode: Effect.succeed(Redacted.make("000000")),
        },
        testOptions,
      ).pipe(Effect.provide(Layer.mergeAll(mfa.http, MockConnections)), Effect.flip);

      assert.deepStrictEqual(
        error,
        new TelemetryProviderAuthError({
          provider: "garmin",
          reason: "Garmin rejected the MFA verification code",
        }),
      );
      assert.strictEqual(mfa.verifications.length, 1);
    }),
  );

  it.effect("downloads an Activity's original file and answers none when Garmin has none", () =>
    Effect.gen(function* () {
      const now = DateTime.makeUnsafe("2026-11-10T08:00:00.000Z");
      yield* TestClock.setTime(now.epochMilliseconds);

      const stored = yield* makeStoredConnection(
        makeCredentials("access-token-valid", "2026-11-10T20:00:00.000Z"),
        now,
      );

      const seen: Array<string> = [];

      const MockHttp = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          seen.push(`${url.pathname} ${request.headers["authorization"] ?? ""}`);

          return Effect.succeed(
            url.pathname.endsWith("/123")
              ? HttpClientResponse.fromWeb(request, new Response(new Uint8Array([80, 75, 3, 4])))
              : textResponse(request, "", 404),
          );
        }),
      );

      const MockConnections = Layer.mock(ProviderConnectionStore, {
        findByUserAndProvider: () => Effect.succeedSome(stored),
      });

      const [found, missing] = yield* Effect.gen(function* () {
        const provider = yield* TelemetryProvider;

        return yield* Effect.all([
          provider.readActivityFile(alice, ExternalActivityId.make("123")),
          provider.readActivityFile(alice, ExternalActivityId.make("404")),
        ]);
      }).pipe(
        Effect.provide(
          GarminTelemetryProvider.layer(testOptions).pipe(
            Layer.provide(Layer.mergeAll(MockHttp, MockConnections)),
          ),
        ),
      );

      assert.deepStrictEqual(seen, [
        "/download-service/files/activity/123 Bearer access-token-valid",
        "/download-service/files/activity/404 Bearer access-token-valid",
      ]);
      assert.deepStrictEqual(
        Option.map(found, (file) => [...file]),
        Option.some([80, 75, 3, 4]),
      );
      assert.isTrue(Option.isNone(missing));
    }),
  );

  it.effect("fails every read with TelemetryProviderUnavailableError when not configured", () =>
    Effect.gen(function* () {
      const error = yield* Effect.gen(function* () {
        const provider = yield* TelemetryProvider;

        return yield* provider.readRange(alice, {
          from: Day.make("2026-11-10"),
          to: Day.make("2026-11-10"),
        });
      }).pipe(Effect.provide(GarminTelemetryProvider.layerNotConfigured), Effect.flip);

      assert.strictEqual(error._tag, "TelemetryProviderUnavailableError");
    }),
  );
});
