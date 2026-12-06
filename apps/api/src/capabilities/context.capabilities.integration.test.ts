import { Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { PgTestLayer } from "@body-os/database/testing";
import { BUILT_IN_TAGS, CheckIn } from "@body-os/domain/context/check-in";
import { User, UserId } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";

import { AppLayer } from "../app.layer.ts";
import { callTool, ProgramResult, read, RESOURCE, send, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

const bob = new User({ id: UserId.make("user-bob"), name: "Bob", email: "bob@example.com" });

const users = { "session=alice": alice, "session=bob": bob } as const;

const tokens = { "alice-token": alice, "bob-token": bob } as const;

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
    accessTokenUserOf: (token: string) =>
      Effect.succeed(token === "bob-token" ? tokens["bob-token"] : tokens["alice-token"]),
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

const SeededPostgres = Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer));

const serve = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const { handler, dispose } = HttpRouter.toWebHandler(
    AppLayer.pipe(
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

const api = (
  cookie: keyof typeof users,
  method: "GET" | "PUT",
  path: string,
  body?: { readonly [key: string]: Json },
) =>
  new Request(`http://localhost/api/context${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const CheckInList = Schema.Struct({ checkIns: Schema.Array(CheckIn) });

const TagList = Schema.Struct({ tags: Schema.Array(Schema.String) });

const ALICE = "Bearer alice-token";

describe("Context capabilities on Postgres", () => {
  layer(SeededPostgres)((it) => {
    it.effect("logs a Check-in over HttpApi and replaces it when the Day is logged again", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const first = yield* send(
          handler,
          api("session=alice", "PUT", "/check-ins/2026-12-05", {
            tags: ["alkohol", "sauna"],
            energy: 3,
            note: "Wesele",
          }),
        );

        const logged = yield* json(CheckIn, first);

        const second = yield* send(
          handler,
          api("session=alice", "PUT", "/check-ins/2026-12-05", { soreness: 2 }),
        );

        const replaced = yield* json(CheckIn, second);

        const read = yield* json(
          CheckIn,
          yield* send(handler, api("session=alice", "GET", "/check-ins/2026-12-05")),
        );

        assert.strictEqual(first.status, 200);
        assert.deepStrictEqual<ReadonlyArray<string>>(logged.tags, ["alkohol", "sauna"]);
        assert.strictEqual(logged.energy, 3);
        assert.strictEqual(second.status, 200);
        assert.deepStrictEqual(replaced.tags, []);
        assert.isNull(replaced.energy);
        assert.isNull(replaced.note);
        assert.strictEqual(replaced.soreness, 2);
        assert.deepStrictEqual(read, replaced);
      }),
    );

    it.effect("answers 404 for a Day without a Check-in and hides other Users' Check-ins", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          api("session=alice", "PUT", "/check-ins/2026-12-04", { tags: ["ekrany"] }),
        );

        const empty = yield* send(handler, api("session=alice", "GET", "/check-ins/2026-01-01"));
        const forBob = yield* send(handler, api("session=bob", "GET", "/check-ins/2026-12-04"));

        assert.strictEqual(empty.status, 404);
        assert.strictEqual(forBob.status, 404);
      }),
    );

    it.effect("refuses an Energy outside the scale and a Day that is not a calendar date", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const energy = yield* send(
          handler,
          api("session=alice", "PUT", "/check-ins/2026-12-03", { energy: 6 }),
        );

        const day = yield* send(
          handler,
          api("session=alice", "PUT", "/check-ins/2026-02-30", { energy: 3 }),
        );

        assert.strictEqual(energy.status, 400);
        assert.strictEqual(day.status, 400);
      }),
    );

    it.effect("lists the Check-ins of a range of Days and refuses a range that ends first", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        for (const day of ["2026-11-01", "2026-11-02", "2026-11-03"]) {
          yield* send(handler, api("session=alice", "PUT", `/check-ins/${day}`, { energy: 4 }));
        }

        const listed = yield* json(
          CheckInList,
          yield* send(
            handler,
            api("session=alice", "GET", "/check-ins?from=2026-11-02&to=2026-11-30"),
          ),
        );

        const backwards = yield* send(
          handler,
          api("session=alice", "GET", "/check-ins?from=2026-11-03&to=2026-11-01"),
        );

        assert.deepStrictEqual(
          listed.checkIns.map((checkIn) => checkIn.day),
          ["2026-11-02", "2026-11-03"],
        );
        assert.strictEqual(backwards.status, 422);
      }),
    );

    it.effect("logs a Check-in through MCP that HttpApi then reads", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const { result } = yield* read(
          ToolResult(CheckIn),
          yield* send(
            handler,
            callTool(ALICE, "body_os.log_daily_context", {
              day: "2026-10-20",
              tags: ["kofeina >15:00", "drzemka"],
              energy: 2,
            }),
          ),
        );

        const overHttp = yield* json(
          CheckIn,
          yield* send(handler, api("session=alice", "GET", "/check-ins/2026-10-20")),
        );

        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual<ReadonlyArray<string>>(result.structuredContent.tags, [
          "kofeina >15:00",
          "drzemka",
        ]);
        assert.deepStrictEqual<ReadonlyArray<string>>(overHttp.tags, ["kofeina >15:00", "drzemka"]);
        assert.strictEqual(overHttp.energy, 2);
      }),
    );

    it.effect("replaces a Check-in through MCP and lists it with the range tool", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          callTool(ALICE, "body_os.log_daily_context", { day: "2026-10-21", energy: 5 }),
        );
        yield* send(
          handler,
          callTool(ALICE, "body_os.log_daily_context", { day: "2026-10-21", soreness: 3 }),
        );

        const { result } = yield* read(
          ToolResult(CheckInList),
          yield* send(
            handler,
            callTool(ALICE, "body_os.list_check_ins", { from: "2026-10-21", to: "2026-10-21" }),
          ),
        );

        assert.strictEqual(result.structuredContent.checkIns.length, 1);
        assert.isNull(result.structuredContent.checkIns[0]?.energy);
        assert.strictEqual(result.structuredContent.checkIns[0]?.soreness, 3);
      }),
    );

    it.effect("lists the built-in Tags, then the User's own, over MCP code mode", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          callTool(ALICE, "body_os.log_daily_context", {
            day: "2026-10-22",
            tags: ["zimny prysznic"],
          }),
        );

        const { result } = yield* read(
          ToolResult(ProgramResult),
          yield* send(
            handler,
            callTool(ALICE, "execute", {
              code: 'const { tags } = await tools["body_os.list_tags"]({}); return tags;',
            }),
          ),
        );

        const overHttp = yield* json(
          TagList,
          yield* send(handler, api("session=bob", "GET", "/tags")),
        );

        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual(result.structuredContent.result.slice(0, BUILT_IN_TAGS.length), [
          ...BUILT_IN_TAGS,
        ]);
        assert.include(result.structuredContent.result, "zimny prysznic");
        assert.deepStrictEqual(overHttp.tags, [...BUILT_IN_TAGS]);
      }),
    );
  });
});
