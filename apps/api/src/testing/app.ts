import { Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { TelemetryProvider } from "@body-os/core/telemetry";
import { WorkoutSyncProvider } from "@body-os/core/training";
import { PgTestLayer } from "@body-os/database/testing";
import { User, UserId } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { DateTime, Effect, Layer, Option } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";

import { AppLayer } from "../app.layer.ts";
import { RESOURCE } from "./mcp.ts";

export const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

export const bob = new User({
  id: UserId.make("user-bob"),
  name: "Bob",
  email: "bob@example.com",
});

const users = { "session=alice": alice, "session=bob": bob } as const;

export type SessionCookie = keyof typeof users;

type Session = Effect.Success<ReturnType<typeof Auth.Service.sessionOf>>;

const signedUpAt = DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00.000Z"));

const expiresAt = DateTime.toDateUtc(DateTime.makeUnsafe("2100-01-01T00:00:00.000Z"));

const sessionFor = (user: User): Session => ({
  session: {
    id: `session-${user.id}`,
    userId: user.id,
    token: `token-${user.id}`,
    expiresAt,
    createdAt: signedUpAt,
    updatedAt: signedUpAt,
  },
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: true,
    createdAt: signedUpAt,
    updatedAt: signedUpAt,
  },
});

const AuthFake = Layer.mock(Auth)({
  sessionOf: (headers) => {
    const user = Object.entries(users).find(([cookie]) => cookie === headers["cookie"])?.[1];

    return Effect.succeed(user === undefined ? null : sessionFor(user));
  },
  mcpResourceServer: Option.some({
    resource: RESOURCE,
    accessTokenUserOf: (token: string) => Effect.succeed(token === "bob-token" ? bob : alice),
  }),
});

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-alice', 'Alice', 'alice@example.com', true),
           ('user-bob', 'Bob', 'bob@example.com', true)
  `;
});

export const layerSeededPostgres = Layer.effectDiscard(seedUsers).pipe(
  Layer.provideMerge(PgTestLayer),
);

export const serveApp = (
  telemetryProvider: Layer.Layer<TelemetryProvider>,
  workoutSyncProvider: Layer.Layer<WorkoutSyncProvider> = WorkoutSyncProvider.layerNotConfigured,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const { handler, dispose } = HttpRouter.toWebHandler(
      AppLayer.pipe(
        Layer.provide(telemetryProvider),
        Layer.provide(workoutSyncProvider),
        Layer.provide(Layer.succeed(SqlClient.SqlClient, sql)),
        Layer.provide(SocialSignIn.layer({ github: Option.none(), google: Option.none() })),
        Layer.provide(AuthFake),
        Layer.provide(HttpServer.layerServices),
        Layer.provide(layerSubprocess().pipe(Layer.provide(NodeServices.layer))),
      ),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    return handler;
  });

export const TelemetryProviderUnused = Layer.mock(TelemetryProvider)({ kind: "garmin" });
