import {
  DEFAULT_WATER_GOAL,
  Drink,
  DrinkId,
  GlassMl,
  WaterGlasses,
  WaterGoal,
} from "@body-os/domain/context/drink";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { DrinkStore } from "./drink.store.ts";
import type { DrinkStoreApi } from "./drink.store.ts";
import { DrinksService } from "./drinks.service.ts";

const alice = UserId.make("user-alice");

const espressoId = DrinkId.make("00000000-0000-4000-8000-000000000001");

const warsaw = (iso: string) =>
  DateTime.makeZonedUnsafe(iso, { timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000) });

const storedWine = new Drink({
  id: espressoId,
  kind: "alcohol",
  day: Day.make("2026-12-05"),
  drunkAt: warsaw("2026-12-05T20:00:00+01:00"),
});

const withStore = (store: Partial<DrinkStoreApi>) =>
  DrinksService.layer.pipe(Layer.provide(Layer.mock(DrinkStore)(store)));

const insertingStore = withStore({ insert: (_userId, drink) => Effect.succeed(drink) });

describe("DrinksService", () => {
  it.effect("puts a Drink on the Day of drunkAt in the User's offset", () =>
    Effect.gen(function* () {
      const drinks = yield* DrinksService;

      const logged = yield* drinks.log(alice, {
        id: espressoId,
        kind: "coffee",
        drunkAt: warsaw("2026-12-07T00:30:00+01:00"),
      });

      assert.strictEqual(logged.day, "2026-12-07");
      assert.strictEqual(DateTime.formatIsoZoned(logged.drunkAt), "2026-12-07T00:30:00.000+01:00");
    }).pipe(Effect.provide(insertingStore)),
  );

  it.effect("stamps a Drink logged without drunkAt with the current time in UTC", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T23:45:00.000Z"));
      const drinks = yield* DrinksService;

      const logged = yield* drinks.log(alice, { id: espressoId, kind: "water" });

      assert.strictEqual(logged.day, "2026-12-06");
      assert.strictEqual(DateTime.formatIsoZoned(logged.drunkAt), "2026-12-06T23:45:00.000+00:00");
    }).pipe(Effect.provide(insertingStore)),
  );

  it.effect("answers with the stored Drink when the id is already logged", () =>
    Effect.gen(function* () {
      const drinks = yield* DrinksService;

      const logged = yield* drinks.log(alice, { id: espressoId, kind: "coffee" });

      assert.deepStrictEqual(logged, storedWine);
    }).pipe(Effect.provide(withStore({ insert: () => Effect.succeed(storedWine) }))),
  );

  it.effect("answers a Day with the default Water Goal before the User set one", () =>
    Effect.gen(function* () {
      const drinks = yield* DrinksService;

      const drinkDay = yield* drinks.getDay(alice, Day.make("2026-12-07"));

      assert.deepStrictEqual(drinkDay.drinks, []);
      assert.deepStrictEqual(drinkDay.waterGoal, DEFAULT_WATER_GOAL);
      assert.strictEqual(drinkDay.waterGoal.glasses, 8);
      assert.strictEqual(drinkDay.waterGoal.glassMl, 250);
    }).pipe(
      Effect.provide(
        withStore({
          listOfDay: () => Effect.succeed([]),
          findWaterGoal: () => Effect.succeedNone,
        }),
      ),
    ),
  );

  it.effect("answers a Day with the Water Goal the User set", () =>
    Effect.gen(function* () {
      const drinks = yield* DrinksService;

      const drinkDay = yield* drinks.getDay(alice, Day.make("2026-12-07"));

      assert.strictEqual(drinkDay.waterGoal.glasses, 10);
      assert.strictEqual(drinkDay.waterGoal.glassMl, 300);
    }).pipe(
      Effect.provide(
        withStore({
          listOfDay: () => Effect.succeed([]),
          findWaterGoal: () =>
            Effect.succeedSome(
              new WaterGoal({ glasses: WaterGlasses.make(10), glassMl: GlassMl.make(300) }),
            ),
        }),
      ),
    ),
  );

  it.effect("stamps a Water Goal with the current time", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-07T08:00:00.000Z"));
      const drinks = yield* DrinksService;

      const stamped = yield* drinks.setWaterGoal(alice, {
        glasses: WaterGlasses.make(6),
        glassMl: GlassMl.make(500),
      });

      assert.strictEqual(stamped.glasses, 6);
      assert.strictEqual(stamped.glassMl, 500);
    }).pipe(
      Effect.provide(
        withStore({
          saveWaterGoal: (_userId, goal, updatedAt) =>
            DateTime.formatIso(updatedAt) === "2026-12-07T08:00:00.000Z"
              ? Effect.succeed(new WaterGoal(goal))
              : Effect.die(new Error("The Water Goal was not stamped with the current time")),
        }),
      ),
    ),
  );
});
