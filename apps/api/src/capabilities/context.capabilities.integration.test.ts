import { BUILT_IN_TAGS, CheckIn } from "@body-os/domain/context/check-in";
import { Drink, DrinkDay, WaterGoal } from "@body-os/domain/context/drink";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, ProgramResult, read, send, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const serve = serveApp(TelemetryProviderUnused);

const api = (
  cookie: SessionCookie,
  method: "GET" | "PUT" | "DELETE",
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

const COFFEE_ID = "00000000-0000-4000-8000-000000000101";

const WATER_ID = "00000000-0000-4000-8000-000000000102";

describe("Context capabilities on Postgres", () => {
  layer(layerSeededPostgres)((it) => {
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

    it.effect("logs a Drink once over HttpApi, reads it on its Day and deletes it twice", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const first = yield* send(
          handler,
          api("session=alice", "PUT", `/drinks/${COFFEE_ID}`, {
            kind: "coffee",
            drunkAt: "2026-12-07T00:30:00+01:00",
          }),
        );

        const logged = yield* json(Drink, first);

        const again = yield* json(
          Drink,
          yield* send(
            handler,
            api("session=alice", "PUT", `/drinks/${COFFEE_ID}`, { kind: "alcohol" }),
          ),
        );

        const day = yield* json(
          DrinkDay,
          yield* send(handler, api("session=alice", "GET", "/drink-days/2026-12-07")),
        );

        const forBob = yield* json(
          DrinkDay,
          yield* send(handler, api("session=bob", "GET", "/drink-days/2026-12-07")),
        );

        const deleted = yield* send(
          handler,
          api("session=alice", "DELETE", `/drinks/${COFFEE_ID}`),
        );

        const deletedAgain = yield* send(
          handler,
          api("session=alice", "DELETE", `/drinks/${COFFEE_ID}`),
        );

        const afterDelete = yield* json(
          DrinkDay,
          yield* send(handler, api("session=alice", "GET", "/drink-days/2026-12-07")),
        );

        assert.strictEqual(first.status, 200);
        assert.strictEqual(logged.day, "2026-12-07");
        assert.strictEqual(logged.kind, "coffee");
        assert.deepStrictEqual(again, logged);
        assert.deepStrictEqual(day.drinks, [logged]);
        assert.deepStrictEqual([day.waterGoal.glasses, day.waterGoal.glassMl], [8, 250]);
        assert.deepStrictEqual(forBob.drinks, []);
        assert.isBelow(deleted.status, 300);
        assert.isBelow(deletedAgain.status, 300);
        assert.deepStrictEqual(afterDelete.drinks, []);
      }),
    );

    it.effect(
      "sets the Water Goal over MCP, which HttpApi then reads, and refuses one out of range",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          const { result } = yield* read(
            ToolResult(WaterGoal),
            yield* send(
              handler,
              callTool(ALICE, "body_os.set_water_goal", { glasses: 10, glassMl: 300 }),
            ),
          );

          yield* send(
            handler,
            callTool(ALICE, "body_os.log_drink", {
              id: WATER_ID,
              kind: "water",
              drunkAt: "2026-12-06T09:00:00+01:00",
            }),
          );

          const day = yield* json(
            DrinkDay,
            yield* send(handler, api("session=alice", "GET", "/drink-days/2026-12-06")),
          );

          const tooMany = yield* send(
            handler,
            api("session=alice", "PUT", "/water-goal", { glasses: 21, glassMl: 250 }),
          );

          assert.isFalse(result.isError ?? false);
          assert.strictEqual(result.structuredContent.glasses, 10);
          assert.deepStrictEqual([day.waterGoal.glasses, day.waterGoal.glassMl], [10, 300]);
          assert.deepStrictEqual(
            day.drinks.map((drink) => drink.kind),
            ["water"],
          );
          assert.strictEqual(tooMany.status, 400);
        }),
    );
  });
});
