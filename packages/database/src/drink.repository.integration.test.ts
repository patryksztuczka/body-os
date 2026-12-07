import { DrinkStore } from "@body-os/core/context";
import { Drink, DrinkId, GlassMl, WaterGlasses } from "@body-os/domain/context/drink";
import type { DrinkKind } from "@body-os/domain/context/drink";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { DrinkRepository } from "./drink.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const loggedAt = DateTime.makeUnsafe("2026-12-07T12:00:00.000Z");

const zoned = (iso: string, offsetHours: number) =>
  DateTime.makeZonedUnsafe(iso, {
    timeZone: DateTime.zoneMakeOffset(offsetHours * 60 * 60 * 1000),
  });

const drinkId = (n: number) =>
  DrinkId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);

const drink = (n: number, kind: DrinkKind, drunkAt: DateTime.Zoned) =>
  new Drink({ id: drinkId(n), kind, day: Day.make(DateTime.formatIsoDate(drunkAt)), drunkAt });

const DrinkStoreOnPostgres = DrinkRepository.layer.pipe(Layer.provideMerge(PgTestLayer));

describe("DrinkStore on Postgres", () => {
  layer(DrinkStoreOnPostgres)((it) => {
    it.effect("stores a Drink once and reads it back with its offset", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-drinks-twice");
        const store = yield* DrinkStore;
        const coffee = drink(1, "coffee", zoned("2026-12-07T00:30:00+01:00", 1));

        const first = yield* store.insert(userId, coffee, loggedAt);

        const second = yield* store.insert(
          userId,
          drink(1, "alcohol", zoned("2026-12-08T20:00:00+01:00", 1)),
          loggedAt,
        );

        const listed = yield* store.listOfDay(userId, Day.make("2026-12-07"));

        assert.deepStrictEqual(
          [first.day, first.kind, DateTime.formatIsoZoned(first.drunkAt)],
          ["2026-12-07", "coffee", "2026-12-07T00:30:00.000+01:00"],
        );
        assert.deepStrictEqual(second, first);
        assert.deepStrictEqual(listed, [first]);
      }),
    );

    it.effect("lists the Drinks of one Day oldest first", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-drinks-a-day");
        const store = yield* DrinkStore;

        yield* store.insert(
          userId,
          drink(13, "water", zoned("2026-12-05T18:00:00+01:00", 1)),
          loggedAt,
        );
        yield* store.insert(
          userId,
          drink(11, "coffee", zoned("2026-12-05T07:15:00+01:00", 1)),
          loggedAt,
        );
        yield* store.insert(
          userId,
          drink(12, "water", zoned("2026-12-05T10:00:00+00:00", 0)),
          loggedAt,
        );
        yield* store.insert(
          userId,
          drink(14, "alcohol", zoned("2026-12-06T00:10:00+01:00", 1)),
          loggedAt,
        );

        const listed = yield* store.listOfDay(userId, Day.make("2026-12-05"));

        assert.deepStrictEqual(
          listed.map((stored) => stored.id),
          [drinkId(11), drinkId(12), drinkId(13)],
        );
      }),
    );

    it.effect("deletes a Drink and succeeds when it is not there", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-deletes-drinks");
        const store = yield* DrinkStore;
        const water = drink(21, "water", zoned("2026-12-04T09:00:00+01:00", 1));

        yield* store.insert(userId, water, loggedAt);
        yield* store.remove(userId, water.id);
        yield* store.remove(userId, water.id);

        assert.deepStrictEqual(yield* store.listOfDay(userId, water.day), []);
      }),
    );

    it.effect("keeps one User's Drinks and Water Goal from another", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("user-drinks-alice");
        const bob = yield* insertUser("user-drinks-bob");
        const store = yield* DrinkStore;
        const coffee = drink(31, "coffee", zoned("2026-12-03T08:00:00+01:00", 1));

        yield* store.insert(alice, coffee, loggedAt);
        yield* store.remove(bob, coffee.id);
        yield* store.saveWaterGoal(
          alice,
          { glasses: WaterGlasses.make(10), glassMl: GlassMl.make(300) },
          loggedAt,
        );

        assert.deepStrictEqual(yield* store.listOfDay(bob, coffee.day), []);
        assert.deepStrictEqual(yield* store.listOfDay(alice, coffee.day), [coffee]);
        assert.isTrue(Option.isNone(yield* store.findWaterGoal(bob)));
      }),
    );

    it.effect("replaces the Water Goal set again", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-sets-water-goal");
        const store = yield* DrinkStore;

        const before = yield* store.findWaterGoal(userId);

        yield* store.saveWaterGoal(
          userId,
          { glasses: WaterGlasses.make(8), glassMl: GlassMl.make(250) },
          loggedAt,
        );

        const replaced = yield* store.saveWaterGoal(
          userId,
          { glasses: WaterGlasses.make(12), glassMl: GlassMl.make(500) },
          loggedAt,
        );

        const found = yield* store.findWaterGoal(userId);

        assert.isTrue(Option.isNone(before));
        assert.deepStrictEqual([replaced.glasses, replaced.glassMl], [12, 500]);
        assert.deepStrictEqual(Option.getOrUndefined(found), replaced);
      }),
    );

    it.effect("deletes a User's Drinks and Water Goal with the User", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-drinks-gone");
        const store = yield* DrinkStore;
        const sql = yield* SqlClient.SqlClient;
        const water = drink(41, "water", zoned("2026-12-02T09:00:00+01:00", 1));

        yield* store.insert(userId, water, loggedAt);
        yield* store.saveWaterGoal(
          userId,
          { glasses: WaterGlasses.make(6), glassMl: GlassMl.make(330) },
          loggedAt,
        );
        yield* sql`delete from "users" where "id" = ${userId}`;

        assert.deepStrictEqual(yield* store.listOfDay(userId, water.day), []);
        assert.isTrue(Option.isNone(yield* store.findWaterGoal(userId)));
      }),
    );
  });
});
