import { ProviderConnectionStore } from "@body-os/core/telemetry";
import type { EncryptedProviderConnection } from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import { ProviderConnectionId } from "@body-os/domain/telemetry/telemetry";
import { DateTime, Effect, Layer, Predicate, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpClientRequest } from "effect/http";

import type { GarminCredentials } from "../garmin-credentials.ts";
import { encryptGarminCredentials } from "../token-cipher.ts";

export const alice = UserId.make("user-alice");

export const encryptionKey = Redacted.make("garmin-adapter-test-encryption-key-256-bits");

export const testOptions = {
  encryptionKey,
  consumerKey: "test-consumer-key",
  consumerSecret: Redacted.make("test-consumer-secret"),
  ssoBaseUrl: new URL("https://sso.garmin.test"),
  connectApiBaseUrl: new URL("https://connectapi.garmin.test"),
};

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue };

export const makeCredentials = (accessToken: string, expiresAtIso: string): GarminCredentials => ({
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

export const makeStoredConnection = (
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

export const requestText = (request: HttpClientRequest.HttpClientRequest): string =>
  Predicate.isTagged(request.body, "Uint8Array") ? new TextDecoder().decode(request.body.body) : "";

export const jsonReply = (body: JsonValue, status: number = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const emptyReply = (status: number) => new Response(null, { status });

interface GarminCall {
  readonly route: string;
  readonly token: string;
  readonly body: string;
}

export const makeGarminConnect = Effect.fnUntraced(function* (
  respond: (call: GarminCall, earlierCalls: number) => Response,
) {
  const calls: Array<GarminCall> = [];
  const statuses: Array<string> = [];
  const exchanged: Array<string> = [];

  let connection = yield* makeStoredConnection(
    makeCredentials("token-0", "2099-01-01T00:00:00.000Z"),
    yield* DateTime.now,
  );

  const layerHttp = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.gen(function* () {
        yield* Effect.yieldNow;

        if (url.pathname === "/oauth-service/oauth/exchange/user/2.0") {
          const accessToken = `token-${exchanged.length + 1}`;

          exchanged.push(accessToken);

          return HttpClientResponse.fromWeb(
            request,
            jsonReply({
              token_type: "Bearer",
              access_token: accessToken,
              refresh_token: "refresh-token-2",
              expires_in: 3600,
            }),
          );
        }

        const call = {
          route: `${request.method} ${url.pathname}`,
          token: (request.headers["authorization"] ?? "").replace("Bearer ", ""),
          body: requestText(request),
        };

        const earlierCalls = calls.filter(({ route }) => route === call.route).length;

        calls.push(call);

        return HttpClientResponse.fromWeb(request, respond(call, earlierCalls));
      }),
    ),
  );

  const layerConnections = Layer.mock(ProviderConnectionStore, {
    findByUserAndProvider: () => Effect.sync(() => connection).pipe(Effect.asSome),
    updateStatus: (_userId, _provider, status) =>
      Effect.sync(() => {
        statuses.push(status);
      }),
    upsert: (input) =>
      Effect.sync(() => {
        connection = {
          ...connection,
          encryptedCredentials: input.encryptedCredentials,
          encryptionIv: input.encryptionIv,
          expiresAt: input.expiresAt,
          updatedAt: input.now,
          status: input.status,
        };

        return connection;
      }),
  });

  return {
    calls,
    statuses,
    exchanged,
    routes: () => calls.map(({ route }) => route),
    layer: Layer.mergeAll(layerHttp, layerConnections),
  };
});
