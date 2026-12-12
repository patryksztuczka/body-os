import { DayClosureStore, FoodEntryStore, NutritionGoalStore } from "@body-os/core/nutrition";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import {
  FoodEntry,
  foodEntryFields,
  FoodEntryId,
  LoggedServing,
} from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";

import { DayClosureRepository } from "./day-closure.repository.ts";
import { FoodEntryRepository } from "./food-entry.repository.ts";
import { NutritionGoalRepository } from "./nutrition-goal.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const FoodDaysOnPostgres = Layer.mergeAll(
  FoodEntryRepository.layer,
  DayClosureRepository.layer,
  NutritionGoalRepository.layer,
).pipe(Layer.provideMerge(PgTestLayer));

const loggedAt = DateTime.makeUnsafe("2026-12-06T20:00:00.000Z");

const values = new NutritionValues({
  calories: 133,
  protein: 18,
  carbohydrates: 3.5,
  fat: 4,
  sugars: 3.5,
  saturatedFat: 2.5,
  fibre: null,
  salt: 0.1,
});

const twarog = FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") });

const homemade = FoodReference.cases.PersonalProduct.make({
  id: PersonalProductId.make("8b0c3f0e-6f1a-4c55-9a43-5d1c2e1f0a11"),
});

const zoned = (iso: string, offsetHours: number) =>
  DateTime.makeZonedUnsafe(iso, {
    timeZone: DateTime.zoneMakeOffset(offsetHours * 60 * 60 * 1000),
  });

const entry = (
  id: number,
  eatenAt: DateTime.Zoned,
  options: {
    readonly meal?: Meal;
    readonly food?: FoodReference;
    readonly name?: string;
    readonly amount?: number;
    readonly serving?: LoggedServing | null;
  } = {},
) =>
  new FoodEntry({
    id: FoodEntryId.make(`00000000-0000-4000-8000-${String(id).padStart(12, "0")}`),
    day: Day.make(DateTime.formatIsoDate(eatenAt)),
    meal: options.meal ?? "dinner",
    eatenAt,
    food: options.food ?? twarog,
    name: ProductName.make(options.name ?? "Twaróg półtłusty"),
    brand: Brand.make("Piątnica"),
    amount: options.amount ?? 200,
    serving: options.serving ?? null,
    nutritionBasis: "g",
    nutritionValues: values,
  });

const opakowanie = (count: number) =>
  new LoggedServing({ name: ServingName.make("Opakowanie"), count });

describe("FoodEntryStore, DayClosureStore and NutritionGoalStore on Postgres", () => {
  layer(FoodDaysOnPostgres)((it) => {
    it.effect("stores a Food Entry once and reads it back with its offset and snapshot", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-logs-twice");
        const store = yield* FoodEntryStore;

        const dinner = entry(1, zoned("2026-12-06T19:30:00+01:00", 1), {
          amount: 300,
          serving: opakowanie(1.5),
        });

        yield* store.insert(userId, [dinner], loggedAt);
        yield* store.insert(
          userId,
          [new FoodEntry({ ...foodEntryFields(dinner), amount: 999, meal: "snack" })],
          loggedAt,
        );

        const [stored, ...rest] = yield* store.findByIds(userId, [dinner.id]);

        assert.deepStrictEqual(rest, []);
        assert.deepStrictEqual(
          [
            stored?.day,
            stored?.meal,
            stored === undefined ? null : DateTime.formatIsoZoned(stored.eatenAt),
            stored?.amount,
            stored?.serving?.name,
            stored?.serving?.count,
            stored?.nutritionValues.salt,
            stored?.food,
          ],
          [
            "2026-12-06",
            "dinner",
            "2026-12-06T19:30:00.000+01:00",
            300,
            "Opakowanie",
            1.5,
            0.1,
            twarog,
          ],
        );
      }),
    );

    it.effect("keeps one User's Food Entries from another with the same id", () =>
      Effect.gen(function* () {
        const alice = yield* insertUser("user-alice-entries");
        const bob = yield* insertUser("user-bob-entries");
        const store = yield* FoodEntryStore;
        const same = entry(2, zoned("2026-12-06T08:00:00+01:00", 1));

        yield* store.insert(alice, [same], loggedAt);
        yield* store.insert(
          bob,
          [new FoodEntry({ ...foodEntryFields(same), amount: 50 })],
          loggedAt,
        );
        yield* store.remove(bob, same.id);

        assert.deepStrictEqual(
          (yield* store.findByIds(alice, [same.id])).map(({ amount }) => amount),
          [200],
        );
        assert.deepStrictEqual(yield* store.findByIds(bob, [same.id]), []);
      }),
    );

    it.effect("moves and changes entries, and lists a Day's entries by Eaten At", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-moves-entries");
        const store = yield* FoodEntryStore;
        const late = entry(3, zoned("2026-12-06T21:00:00+01:00", 1));
        const early = entry(4, zoned("2026-12-06T07:55:00+01:00", 1), { meal: "breakfast" });
        const yesterday = entry(5, zoned("2026-12-05T19:00:00+01:00", 1));

        yield* store.insert(userId, [late, early, yesterday], loggedAt);
        yield* store.update(
          userId,
          [
            new FoodEntry({
              ...foodEntryFields(late),
              meal: "snack",
              eatenAt: zoned("2026-12-05T23:30:00+01:00", 1),
              day: Day.make("2026-12-05"),
              amount: 100,
              serving: opakowanie(0.5),
            }),
          ],
          loggedAt,
        );

        const today = yield* store.listBetween(
          userId,
          Day.make("2026-12-06"),
          Day.make("2026-12-06"),
        );

        const both = yield* store.listBetween(
          userId,
          Day.make("2026-12-05"),
          Day.make("2026-12-06"),
        );

        assert.deepStrictEqual(
          today.map(({ id }) => id),
          [early.id],
        );
        assert.deepStrictEqual(
          both.map(({ day, meal, amount }) => `${day} ${meal} ${amount}`),
          ["2026-12-05 dinner 200", "2026-12-05 snack 100", "2026-12-06 breakfast 200"],
        );
      }),
    );

    it.effect("lists each food eaten since a moment once, with the amount last logged", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-recent-foods");
        const store = yield* FoodEntryStore;

        yield* store.insert(
          userId,
          [
            entry(10, zoned("2026-11-01T19:00:00+01:00", 1), { amount: 400 }),
            entry(11, zoned("2026-12-01T19:00:00+01:00", 1), {
              amount: 200,
              serving: opakowanie(1),
            }),
            entry(12, zoned("2026-12-03T08:00:00+01:00", 1), {
              food: homemade,
              name: "Skyr domowy",
              amount: 150,
            }),
            entry(13, zoned("2026-11-30T08:00:00+01:00", 1), { amount: 100 }),
          ],
          loggedAt,
        );

        const recent = yield* store.listEatenSince(
          userId,
          DateTime.makeUnsafe("2026-11-06T00:00:00.000Z"),
          20,
        );

        const limited = yield* store.listEatenSince(
          userId,
          DateTime.makeUnsafe("2026-11-06T00:00:00.000Z"),
          1,
        );

        assert.deepStrictEqual(
          recent.map(({ food, amount, serving }) => [food._tag, amount, serving?.count ?? null]),
          [
            ["PersonalProduct", 150, null],
            ["CatalogProduct", 200, 1],
          ],
        );
        assert.deepStrictEqual(
          limited.map(({ food }) => food._tag),
          ["PersonalProduct"],
        );
      }),
    );

    it.effect("finds the foods a User ate before by the words of their name and brand", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-searches-eaten");
        const store = yield* FoodEntryStore;

        yield* store.insert(
          userId,
          [
            entry(20, zoned("2026-12-01T19:00:00+01:00", 1)),
            entry(21, zoned("2026-12-02T08:00:00+01:00", 1), {
              food: homemade,
              name: "Skyr naturalny",
            }),
          ],
          loggedAt,
        );

        const twarogMatches = yield* store.searchEaten(
          userId,
          ["twarog", "piatnica"],
          "prefix",
          20,
        );

        const typo = yield* store.searchEaten(userId, ["skir"], "similar", 20);
        const none = yield* store.searchEaten(userId, ["mleko"], "prefix", 20);

        assert.deepStrictEqual(
          [twarogMatches.count, twarogMatches.foods.map(({ food }) => food._tag)],
          [1, ["CatalogProduct"]],
        );
        assert.deepStrictEqual(
          typo.foods.map(({ food }) => food._tag),
          ["PersonalProduct"],
        );
        assert.deepStrictEqual(none, { count: 0, foods: [] });
      }),
    );

    it.effect("closes a Day once, keeping the first moment, and reopens it", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-closes-days");
        const closures = yield* DayClosureStore;
        const day = Day.make("2026-12-06");

        const first = yield* closures.close(userId, day, loggedAt);

        const again = yield* closures.close(
          userId,
          day,
          DateTime.makeUnsafe("2026-12-06T22:00:00.000Z"),
        );

        const listed = yield* closures.listBetween(userId, Day.make("2026-12-01"), day);

        yield* closures.reopen(userId, day);
        yield* closures.reopen(userId, day);

        assert.deepStrictEqual(
          [first, again, ...listed].map(({ day: closed, closedAt }) => [
            closed,
            DateTime.formatIso(closedAt),
          ]),
          [
            ["2026-12-06", "2026-12-06T20:00:00.000Z"],
            ["2026-12-06", "2026-12-06T20:00:00.000Z"],
            ["2026-12-06", "2026-12-06T20:00:00.000Z"],
          ],
        );
        assert.deepStrictEqual(yield* closures.listBetween(userId, day, day), []);
      }),
    );

    it.effect("keeps one Nutrition Goal per first Day, the last one set", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-sets-goals");
        const goals = yield* NutritionGoalStore;

        const goal = {
          calories: 2450,
          proteinPerKilogram: 1.8,
          referenceWeight: 82.4,
          pace: null,
          appliesFrom: Day.make("2026-11-20"),
          setAt: loggedAt,
        };

        yield* goals.save(userId, goal);
        yield* goals.save(userId, { ...goal, appliesFrom: Day.make("2026-12-07"), calories: 2400 });
        yield* goals.save(userId, {
          ...goal,
          appliesFrom: Day.make("2026-12-07"),
          calories: 2350,
          pace: -0.25,
        });

        assert.deepStrictEqual(
          (yield* goals.listUpTo(userId, Day.make("2026-12-07"))).map(
            ({ appliesFrom, calories, pace, referenceWeight }) => [
              appliesFrom,
              calories,
              pace,
              referenceWeight,
            ],
          ),
          [
            ["2026-11-20", 2450, null, 82.4],
            ["2026-12-07", 2350, -0.25, 82.4],
          ],
        );
        assert.lengthOf(yield* goals.listUpTo(userId, Day.make("2026-12-06")), 1);
      }),
    );

    it.effect(
      "deletes queued Nutrition Goals after the saved Day while keeping earlier ones and staying idempotent",
      () =>
        Effect.gen(function* () {
          const alice = yield* insertUser("user-revises-goal");
          const bob = yield* insertUser("user-keeps-queued-goal");
          const goals = yield* NutritionGoalStore;

          const base = {
            calories: 2450,
            proteinPerKilogram: 1.8,
            referenceWeight: 82.4,
            pace: null,
            setAt: loggedAt,
          };

          yield* goals.save(alice, { ...base, appliesFrom: Day.make("2026-11-20") });
          yield* goals.save(alice, {
            ...base,
            appliesFrom: Day.make("2026-12-06"),
            calories: 2400,
          });
          yield* goals.save(alice, {
            ...base,
            appliesFrom: Day.make("2026-12-07"),
            calories: 2350,
          });
          yield* goals.save(alice, {
            ...base,
            appliesFrom: Day.make("2026-12-10"),
            calories: 2300,
          });
          yield* goals.save(bob, { ...base, appliesFrom: Day.make("2026-12-07"), calories: 2600 });

          const revised = {
            ...base,
            appliesFrom: Day.make("2026-12-06"),
            calories: 2200,
            pace: -0.5 as const,
          };

          yield* goals.save(alice, revised);
          yield* goals.save(alice, revised);

          assert.deepStrictEqual(
            (yield* goals.listUpTo(alice, Day.make("2026-12-31"))).map(
              ({ appliesFrom, calories, pace }) => [appliesFrom, calories, pace],
            ),
            [
              ["2026-11-20", 2450, null],
              ["2026-12-06", 2200, -0.5],
            ],
          );
          assert.deepStrictEqual(
            (yield* goals.listUpTo(bob, Day.make("2026-12-31"))).map(
              ({ appliesFrom, calories }) => [appliesFrom, calories],
            ),
            [["2026-12-07", 2600]],
          );
        }),
    );
  });
});
