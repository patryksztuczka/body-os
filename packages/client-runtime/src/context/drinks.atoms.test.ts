import {
  DEFAULT_WATER_GOAL,
  Drink,
  DrinkDay,
  DrinkId,
  GlassMl,
  WaterGlasses,
  WaterGoal,
} from "@body-os/domain/context/drink";
import { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Deferred, Effect, Layer, Option, Random, Ref, Schema } from "effect";
import type { Duration } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";

import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
import { TrainingClient } from "../training/index.ts";
import { CheckIns } from "./check-ins.ts";
import {
  deleteDrink,
  drinkDay,
  loggedDrinkNotice,
  logDrink,
  setWaterGoal,
  showLoggedDrink,
} from "./drinks.atoms.ts";
import { DrinksUnavailableError } from "./drinks.errors.ts";
import { Drinks } from "./drinks.ts";
import type { DrinksApi } from "./drinks.ts";

const monday = Day.make("2026-12-07");

const loggedAt = DateTime.makeZonedUnsafe("2026-12-07T13:52:00.000Z", {
  timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
});

type Stored = { readonly drinks: ReadonlyArray<Drink>; readonly goal: WaterGoal };

const drinksInMemory = (stored: Ref.Ref<Stored>): Partial<DrinksApi> => ({
  getDay: (day) =>
    Ref.get(stored).pipe(
      Effect.map(
        ({ drinks, goal }) =>
          new DrinkDay({
            day,
            drinks: drinks.filter((drink) => drink.day === day),
            waterGoal: goal,
          }),
      ),
    ),
  log: ({ id, kind, drunkAt }) =>
    Ref.modify(stored, (current) => {
      const saved = new Drink({ id, kind, day: monday, drunkAt: drunkAt ?? loggedAt });

      return [saved, { ...current, drinks: [...current.drinks, saved] }];
    }),
  delete: (id) =>
    Ref.update(stored, (current) => ({
      ...current,
      drinks: current.drinks.filter((drink) => drink.id !== id),
    })),
  setWaterGoal: (goal) =>
    Ref.modify(stored, (current) => {
      const saved = new WaterGoal(goal);

      return [saved, { ...current, goal: saved }];
    }),
});

const registryWith = Effect.fnUntraced(function* (drinks: Partial<DrinksApi>) {
  const testServices = yield* Effect.context<never>();

  return yield* Effect.acquireRelease(
    Effect.sync(() =>
      AtomRegistry.make({
        initialValues: [
          Atom.initialValue(
            clientLayer,
            Layer.mergeAll(
              Layer.succeedContext(testServices),
              Layer.mock(Drinks, drinks),
              Layer.mock(BodyClient, {}),
              Layer.mock(CheckIns, {}),
              Layer.mock(DiagnosticsClient, {}),
              Layer.mock(SignInMethodsClient, {}),
              Layer.mock(McpClientDirectory, {}),
              Layer.mock(TelemetryClient, {}),
              Layer.mock(TrainingClient, {}),
              Layer.mock(NutritionClient, {}),
            ),
          ),
        ],
      }),
    ),
    (registry) => Effect.sync(() => registry.dispose()),
  );
});

const emptyStore = Ref.make<Stored>({ drinks: [], goal: DEFAULT_WATER_GOAL });

const passing = (duration: Duration.Input) =>
  TestClock.adjust(duration).pipe(Effect.andThen(Effect.yieldNow), Effect.andThen(Effect.yieldNow));

describe("drink atoms", () => {
  it.effect("read the Day again after a Drink is logged, under a new UUID each time", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(drinksInMemory(yield* emptyStore));

      registry.mount(drinkDay(monday));
      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );

      registry.mount(logDrink);
      registry.set(logDrink, { kind: "coffee" });
      const first = yield* AtomRegistry.getResult(registry, logDrink);
      registry.set(logDrink, { kind: "coffee" });
      const second = yield* AtomRegistry.getResult(registry, logDrink);

      const found = yield* AtomRegistry.getResult(registry, drinkDay(monday));

      assert.deepStrictEqual(
        found.drinks.map((drink) => drink.kind),
        ["coffee", "coffee"],
      );
      assert.isTrue(Schema.is(DrinkId)(first.id));
      assert.notStrictEqual(first.id, second.id);
    }).pipe(Random.withSeed("log-drink")),
  );

  it.effect("read the Day again after a Drink is deleted", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(drinksInMemory(yield* emptyStore));

      registry.mount(logDrink);
      registry.set(logDrink, { kind: "water" });
      const logged = yield* AtomRegistry.getResult(registry, logDrink);

      registry.mount(drinkDay(monday));
      yield* AtomRegistry.getResult(registry, drinkDay(monday));

      registry.mount(deleteDrink);
      registry.set(deleteDrink, logged.id);
      yield* AtomRegistry.getResult(registry, deleteDrink);

      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );
    }).pipe(Random.withSeed("delete-drink")),
  );

  it.effect("read the new Water Goal once it is set", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(drinksInMemory(yield* emptyStore));

      registry.mount(drinkDay(monday));
      yield* AtomRegistry.getResult(registry, drinkDay(monday));

      registry.mount(setWaterGoal);
      registry.set(setWaterGoal, { glasses: WaterGlasses.make(10), glassMl: GlassMl.make(330) });
      yield* AtomRegistry.getResult(registry, setWaterGoal);

      const { waterGoal } = yield* AtomRegistry.getResult(registry, drinkDay(monday));

      assert.strictEqual(waterGoal.glasses, 10);
      assert.strictEqual(waterGoal.glassMl, 330);
    }),
  );

  it.effect("show a logged Drink for five seconds, and only the newest one", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith({});

      const coffee = new Drink({
        id: DrinkId.make("6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e0f"),
        kind: "coffee",
        day: monday,
        drunkAt: loggedAt,
      });

      const water = new Drink({
        id: DrinkId.make("7a2d3b5f-2c3d-4e4f-9a51-6b7c8d9e0f1a"),
        kind: "water",
        day: monday,
        drunkAt: loggedAt,
      });

      registry.mount(showLoggedDrink);
      registry.set(showLoggedDrink, coffee);

      assert.deepStrictEqual(registry.get(loggedDrinkNotice), Option.some(coffee));

      yield* passing("3 seconds");
      registry.set(showLoggedDrink, water);
      yield* passing("3 seconds");

      assert.deepStrictEqual(registry.get(loggedDrinkNotice), Option.some(water));

      yield* passing("2 seconds");

      assert.isTrue(Option.isNone(registry.get(loggedDrinkNotice)));
    }),
  );

  it.effect("keep the typed failure of a refused log", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith({ log: () => Effect.fail(new UnauthorizedError()) });

      registry.mount(logDrink);
      registry.set(logDrink, { kind: "alcohol" });

      const error = yield* AtomRegistry.getResult(registry, logDrink).pipe(Effect.flip);

      assert.strictEqual(error._tag, "UnauthorizedError");
    }),
  );

  it.effect(
    "show a logged Drink and its notice before the request settles, without duplicating",
    () =>
      Effect.gen(function* () {
        const stored = yield* emptyStore;
        const gate = yield* Deferred.make<void>();
        const base = drinksInMemory(stored);

        const registry = yield* registryWith({
          ...base,
          log: (input) => Deferred.await(gate).pipe(Effect.andThen(base.log!(input))),
        });

        registry.mount(drinkDay(monday));
        yield* AtomRegistry.getResult(registry, drinkDay(monday));

        registry.mount(logDrink);
        registry.set(logDrink, { kind: "coffee", drunkAt: loggedAt });
        yield* Effect.yieldNow;

        const optimistic = yield* AtomRegistry.getResult(registry, drinkDay(monday));

        assert.strictEqual(optimistic.drinks.length, 1);
        assert.strictEqual(optimistic.drinks[0]?.kind, "coffee");
        assert.isTrue(Option.isSome(registry.get(loggedDrinkNotice)));

        yield* Deferred.succeed(gate, undefined);
        yield* AtomRegistry.getResult(registry, logDrink);

        const reconciled = yield* AtomRegistry.getResult(registry, drinkDay(monday));

        assert.strictEqual(reconciled.drinks.length, 1);
      }).pipe(Random.withSeed("optimistic-log")),
  );

  it.effect("roll back an optimistic Drink and its notice when logging fails", () =>
    Effect.gen(function* () {
      const stored = yield* emptyStore;
      const gate = yield* Deferred.make<Drink, DrinksUnavailableError>();
      const base = drinksInMemory(stored);

      const registry = yield* registryWith({
        ...base,
        log: () => Deferred.await(gate),
      });

      registry.mount(drinkDay(monday));
      yield* AtomRegistry.getResult(registry, drinkDay(monday));

      registry.mount(logDrink);
      registry.set(logDrink, { kind: "coffee", drunkAt: loggedAt });
      yield* Effect.yieldNow;

      assert.strictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks.length,
        1,
      );
      assert.isTrue(Option.isSome(registry.get(loggedDrinkNotice)));

      yield* Deferred.fail(gate, new DrinksUnavailableError({ reason: "offline" }));
      yield* AtomRegistry.getResult(registry, logDrink).pipe(Effect.flip);

      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );
      assert.isTrue(Option.isNone(registry.get(loggedDrinkNotice)));
    }).pipe(Random.withSeed("optimistic-log-fail")),
  );

  it.effect("hide an undone Drink at once and wait for its in-flight log before deleting", () =>
    Effect.gen(function* () {
      const stored = yield* emptyStore;
      const logGate = yield* Deferred.make<void>();
      const deletedIds: Array<DrinkId> = [];
      const base = drinksInMemory(stored);

      const registry = yield* registryWith({
        ...base,
        log: (input) => Deferred.await(logGate).pipe(Effect.andThen(base.log!(input))),
        delete: (id) =>
          Effect.sync(() => {
            deletedIds.push(id);
          }).pipe(Effect.andThen(base.delete!(id))),
      });

      registry.mount(drinkDay(monday));
      yield* AtomRegistry.getResult(registry, drinkDay(monday));

      registry.mount(logDrink);
      registry.mount(deleteDrink);
      registry.set(logDrink, { kind: "coffee", drunkAt: loggedAt });
      yield* Effect.yieldNow;

      const shown = registry.get(loggedDrinkNotice);

      assert.isTrue(Option.isSome(shown));

      const id = Option.getOrThrow(shown).id;

      registry.set(deleteDrink, id);
      yield* Effect.yieldNow;

      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );
      assert.isTrue(Option.isNone(registry.get(loggedDrinkNotice)));
      assert.deepStrictEqual(deletedIds, []);

      yield* Deferred.succeed(logGate, undefined);
      yield* AtomRegistry.getResult(registry, deleteDrink);

      assert.deepStrictEqual(deletedIds, [id]);
      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );
    }).pipe(Random.withSeed("optimistic-undo-in-flight")),
  );

  it.effect("restore an optimistically deleted Drink when deletion fails", () =>
    Effect.gen(function* () {
      const stored = yield* emptyStore;
      const deleteGate = yield* Deferred.make<void, DrinksUnavailableError>();
      const base = drinksInMemory(stored);

      const registry = yield* registryWith({
        ...base,
        delete: () => Deferred.await(deleteGate),
      });

      registry.mount(logDrink);
      registry.set(logDrink, { kind: "water", drunkAt: loggedAt });
      const logged = yield* AtomRegistry.getResult(registry, logDrink);

      registry.mount(drinkDay(monday));
      yield* AtomRegistry.getResult(registry, drinkDay(monday));

      registry.mount(deleteDrink);
      registry.set(deleteDrink, logged.id);
      yield* Effect.yieldNow;

      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks,
        [],
      );

      yield* Deferred.fail(deleteGate, new DrinksUnavailableError({ reason: "offline" }));
      yield* AtomRegistry.getResult(registry, deleteDrink).pipe(Effect.flip);

      assert.deepStrictEqual(
        (yield* AtomRegistry.getResult(registry, drinkDay(monday))).drinks.map((d) => d.id),
        [logged.id],
      );
    }).pipe(Random.withSeed("optimistic-delete-fail")),
  );
});
