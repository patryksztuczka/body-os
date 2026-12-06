import { ProviderConnectionStore } from "@body-os/core/telemetry";
import type { TelemetryStorageError } from "@body-os/core/telemetry";
import type { UserId } from "@body-os/domain/identity/user";
import { ProviderConnection } from "@body-os/domain/telemetry/telemetry";
import { Config, Context, Effect, Layer } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

import { connectGarminAccount } from "./garmin-auth.ts";
import type { GarminAuthError, GarminAuthOptions, GarminLoginCredentials } from "./garmin-auth.ts";

export interface GarminConnectApi {
  readonly connect: (
    userId: UserId,
    login: GarminLoginCredentials,
  ) => Effect.Effect<ProviderConnection, GarminAuthError | TelemetryStorageError>;
}

export class GarminConnect extends Context.Service<GarminConnect, GarminConnectApi>()(
  "body-os/garmin/GarminConnect",
) {
  static readonly layer = (options: GarminAuthOptions) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const client = yield* HttpClient.HttpClient;
        const connectionStore = yield* ProviderConnectionStore;

        const connect = Effect.fn("GarminConnect.connect")(function* (
          userId: UserId,
          login: GarminLoginCredentials,
        ) {
          const stored = yield* connectGarminAccount(userId, login, options).pipe(
            Effect.provideService(HttpClient.HttpClient, client),
            Effect.provideService(ProviderConnectionStore, connectionStore),
          );

          return new ProviderConnection({
            id: stored.id,
            userId: stored.userId,
            provider: stored.provider,
            status: stored.status,
            expiresAt: stored.expiresAt,
            connectedAt: stored.connectedAt,
            updatedAt: stored.updatedAt,
            lastSyncedAt: stored.lastSyncedAt,
          });
        });

        return GarminConnect.of({ connect });
      }),
    );

  static readonly layerConfig = Layer.unwrap(
    Effect.gen(function* () {
      const encryptionKey = yield* Config.Redacted("TELEMETRY_TOKEN_ENCRYPTION_KEY");
      const consumerKey = yield* Config.String("GARMIN_OAUTH_CONSUMER_KEY");
      const consumerSecret = yield* Config.Redacted("GARMIN_OAUTH_CONSUMER_SECRET");

      return GarminConnect.layer({ encryptionKey, consumerKey, consumerSecret }).pipe(
        Layer.provide(FetchHttpClient.layer),
      );
    }),
  );
}
