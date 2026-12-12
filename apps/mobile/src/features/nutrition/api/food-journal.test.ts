import { Connectivity } from "@body-os/client-runtime/connectivity";
import {
  FoodJournal,
  FoodJournalLayer,
  FoodJournalStore,
  JournalWrite,
  NutritionClient,
  NutritionUnavailableError,
} from "@body-os/client-runtime/nutrition";
import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import { CatalogProduct } from "@body-os/domain/nutrition/catalog-product";
import { loggedEntryOf, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { NewFoodEntry } from "@body-os/domain/nutrition/food-entry";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { FoodDayClosedError } from "@body-os/domain/nutrition/nutrition.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import {
  Context,
  DateTime,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";

import { phoneDatabase } from "../../../shared/testing/phone-database.ts";
import { eatenAtOn } from "../clock.ts";
import { productOf, startingGoal } from "../testing/food-in-memory.ts";
import { foodJournalStoreLayer } from "./food-journal-sqlite.ts";

const today = Day.make("2026-12-07");

const yesterday = Day.make("2026-12-06");

const tomorrow = Day.make("2026-12-08");

const goalOn = (appliesFrom: Day, calories: number) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    pace: -0.25,
    appliesFrom,
    setAt: DateTime.makeUnsafe(`${appliesFrom}T08:00:00.000Z`),
    targets: derivedTargets({ calories, proteinPerKilogram: 2, referenceWeight: 82 }),
  });

const skyr = productOf({
  barcode: "5900820000165",
  name: "Skyr naturalny",
  brand: "Piątnica",
  kcalPer100: 63,
  proteinPer100: 11,
  servings: [{ name: "Kubek", amount: 150 }],
});

const idOf = (n: number) =>
  FoodEntryId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);

const skyrAt = (n: number, day: Day, hours: number): NewFoodEntry => ({
  id: idOf(n),
  food: foodReferenceOf(skyr),
  amount: 150,
  serving: null,
  meal: "breakfast",
  eatenAt: eatenAtOn(day, { hours, minutes: 0 }),
});

type Outage = "none" | "down" | "hangs" | "losesReply";

const makeApi = Effect.gen(function* () {
  const stored = yield* Ref.make<ReadonlyArray<FoodEntry>>([]);
  const attempts = yield* Ref.make(0);
  const outage = yield* Ref.make<Outage>("none");
  const closedDays = yield* Ref.make<ReadonlyArray<Day>>([]);

  const down = new NutritionUnavailableError({ reason: "connection refused" });

  const reachable = Effect.gen(function* () {
    yield* Ref.update(attempts, (count) => count + 1);

    const now = yield* Ref.get(outage);

    if (now === "down") return yield* down;

    if (now === "hangs") return yield* Effect.never;
  });

  const client: Partial<NutritionClientApi> = {
    getFoodDay: (day) =>
      Effect.gen(function* () {
        yield* reachable;

        const entries = yield* Ref.get(stored);

        return foodDayOf({ day, entries, goal: null, closedAt: null });
      }),
    logFood: (inputs) =>
      Effect.gen(function* () {
        yield* reachable;

        const closed = yield* Ref.get(closedDays);
        const before = yield* Ref.get(stored);

        const fresh = inputs
          .filter((input) => !before.some((entry) => entry.id === input.id))
          .map((input) =>
            loggedEntryOf(
              input,
              skyr,
              input.eatenAt ?? eatenAtOn(today, { hours: 12, minutes: 0 }),
            ),
          );

        const refused = fresh.find((entry) => closed.includes(entry.day));

        if (refused !== undefined) return yield* new FoodDayClosedError({ day: refused.day });

        yield* Ref.set(stored, [...before, ...fresh]);

        if ((yield* Ref.get(outage)) === "losesReply") {
          yield* Ref.set(outage, "none");

          return yield* down;
        }

        const after = yield* Ref.get(stored);

        return inputs.flatMap((input) => after.filter((entry) => entry.id === input.id));
      }),
    deleteFoodEntry: (id) =>
      Effect.gen(function* () {
        yield* reachable;
        yield* Ref.update(stored, (entries) => entries.filter((entry) => entry.id !== id));
      }),
  };

  return { stored, attempts, outage, closedDays, layer: Layer.mock(NutritionClient, client) };
});

const setUp = Effect.gen(function* () {
  const api = yield* makeApi;
  const network = yield* SubscriptionRef.make(true);
  const settled = yield* Ref.make(yield* Deferred.make<void>());

  const phone = Layer.mergeAll(
    foodJournalStoreLayer(Effect.sync(phoneDatabase)),
    Layer.succeed(Connectivity, Connectivity.of({ online: SubscriptionRef.changes(network) })),
  );

  const context = yield* Layer.build(
    FoodJournalLayer.pipe(Layer.provide(api.layer), Layer.provideMerge(phone)),
  );

  const client = Context.get(context, NutritionClient);
  const journal = Context.get(context, FoodJournal);
  const store = Context.get(context, FoodJournalStore);

  yield* store.saveFoods([skyr]);

  const expectSettlement = Effect.map(Ref.get(settled), Deferred.await);

  const onSettled = Effect.gen(function* () {
    const current = yield* Ref.get(settled);

    yield* Ref.set(settled, yield* Deferred.make<void>());
    yield* Deferred.succeed(current, undefined);
  });

  yield* Effect.forkScoped(journal.sync(onSettled));

  const status = Effect.map(Stream.runHead(journal.status), Option.getOrUndefined);

  const goOffline = Effect.andThen(
    SubscriptionRef.set(network, false),
    Stream.runHead(Stream.filter(journal.status, ({ reachable }) => !reachable)),
  );

  return { api, network, client, expectSettlement, status, goOffline };
});

const storedIds = (entries: ReadonlyArray<FoodEntry>) => entries.map(({ id }) => id);

describe("the food journal on the phone", () => {
  it.effect(
    "shows Food Entries logged offline at once and sends each once, in order, when the network returns",
    () =>
      Effect.gen(function* () {
        const { api, network, client, expectSettlement, goOffline } = yield* setUp;

        yield* goOffline;

        yield* client.logFood([skyrAt(1, today, 7)]);
        yield* client.logFood([skyrAt(2, today, 8), skyrAt(3, today, 9)]);

        const offline = yield* client.getFoodDay(today);

        assert.deepStrictEqual(
          offline.meals.flatMap((meal) => meal.entries.map(({ id }) => id)),
          [idOf(1), idOf(2), idOf(3)],
        );
        assert.strictEqual(offline.intake.calories, 3 * 95);
        assert.deepStrictEqual(yield* Ref.get(api.stored), []);

        const settling = yield* expectSettlement;

        yield* SubscriptionRef.set(network, true);
        yield* settling;

        assert.deepStrictEqual(storedIds(yield* Ref.get(api.stored)), [idOf(1), idOf(2), idOf(3)]);
      }),
  );

  it.effect("retries after a network error and stores the Food Entry once", () =>
    Effect.gen(function* () {
      const { api, client, expectSettlement, status } = yield* setUp;

      yield* Ref.set(api.outage, "down");

      const logged = yield* client.logFood([skyrAt(1, today, 7)]);

      assert.deepStrictEqual(storedIds(logged), [idOf(1)]);
      assert.strictEqual((yield* status)?.pending, 1);
      assert.strictEqual((yield* status)?.reachable, false);

      const settling = yield* expectSettlement;

      yield* Ref.set(api.outage, "none");
      yield* TestClock.adjust(Duration.minutes(1));
      yield* settling;

      assert.deepStrictEqual(storedIds(yield* Ref.get(api.stored)), [idOf(1)]);
      assert.strictEqual((yield* status)?.pending, 0);
      assert.strictEqual((yield* status)?.reachable, true);
    }),
  );

  it.effect("sends again when the answer was lost and the api keeps one Food Entry", () =>
    Effect.gen(function* () {
      const { api, client, expectSettlement } = yield* setUp;

      const settling = yield* expectSettlement;

      yield* Ref.set(api.outage, "losesReply");
      yield* client.logFood([skyrAt(1, today, 7)]);

      assert.deepStrictEqual(storedIds(yield* Ref.get(api.stored)), [idOf(1)]);

      yield* TestClock.adjust(Duration.minutes(1));
      yield* settling;

      assert.deepStrictEqual(storedIds(yield* Ref.get(api.stored)), [idOf(1)]);
      assert.isAtLeast(yield* Ref.get(api.attempts), 2);
    }),
  );

  it.effect(
    "sets aside a Food Entry for a Day closed on the api, reports it and sends the rest",
    () =>
      Effect.gen(function* () {
        const { api, network, client, expectSettlement, status, goOffline } = yield* setUp;

        yield* Ref.set(api.closedDays, [yesterday]);
        yield* goOffline;
        yield* client.logFood([skyrAt(1, yesterday, 20)]);
        yield* client.logFood([skyrAt(2, today, 7)]);

        const settling = yield* expectSettlement;

        yield* SubscriptionRef.set(network, true);
        yield* settling;

        const after = yield* status;

        assert.deepStrictEqual(storedIds(yield* Ref.get(api.stored)), [idOf(2)]);
        assert.strictEqual(after?.pending, 0);
        assert.deepStrictEqual(
          after?.rejected.map(({ reason }) => reason),
          ["FoodDayClosedError"],
        );

        const yesterdayOnPhone = yield* client.getFoodDay(yesterday);

        assert.deepStrictEqual(yesterdayOnPhone.meals, []);
      }),
  );

  it.effect("drops a queued Food Entry deleted before it was sent", () =>
    Effect.gen(function* () {
      const { api, client, status, goOffline } = yield* setUp;

      yield* goOffline;
      yield* client.logFood([skyrAt(1, today, 7)]);
      yield* client.deleteFoodEntry(idOf(1));

      assert.strictEqual((yield* status)?.pending, 0);
      assert.deepStrictEqual((yield* client.getFoodDay(today)).meals, []);
      assert.strictEqual(yield* Ref.get(api.attempts), 0);
    }),
  );

  it.effect(
    "answers from the phone at once while the api does not answer, and refreshes when it answers again",
    () =>
      Effect.gen(function* () {
        const { api, client, expectSettlement, status } = yield* setUp;

        yield* client.logFood([skyrAt(1, today, 7)]);
        yield* Ref.set(api.outage, "hangs");

        const first = yield* Effect.forkChild(client.getFoodDay(today));

        yield* TestClock.adjust(Duration.seconds(10));

        assert.deepStrictEqual(
          (yield* Fiber.join(first)).meals.flatMap((meal) => meal.entries.map(({ id }) => id)),
          [idOf(1)],
        );
        assert.strictEqual((yield* status)?.reachable, false);

        const attemptsBefore = yield* Ref.get(api.attempts);
        const atOnce = yield* client.getFoodDay(today);

        assert.strictEqual(atOnce.intake.calories, 95);

        const refreshed = yield* expectSettlement;

        yield* Ref.set(api.outage, "none");
        yield* TestClock.adjust(Duration.seconds(10));
        yield* client.getFoodDay(today);
        yield* refreshed;

        assert.strictEqual((yield* status)?.reachable, true);
        assert.isAbove(yield* Ref.get(api.attempts), attemptsBefore);
      }),
  );

  it.effect(
    "clears cached foods when upgrading from schema version 1 while keeping entries, goals and queued writes",
    () =>
      Effect.gen(function* () {
        const db = phoneDatabase();

        const entry = loggedEntryOf(
          skyrAt(1, today, 7),
          skyr,
          eatenAtOn(today, { hours: 7, minutes: 0 }),
        );

        const goal = startingGoal(2350);
        const queued = JournalWrite.cases.ReopenFoodDay.make({ day: today });

        const encodedCatalog = yield* Schema.encodeEffect(CatalogProduct)(skyr);

        const legacyCatalogJson = JSON.stringify(
          Object.fromEntries(Object.entries(encodedCatalog).filter(([key]) => key !== "verified")),
        );

        const encodedEntry = yield* Schema.encodeEffect(Schema.fromJsonString(FoodEntry))(entry);
        const encodedGoal = yield* Schema.encodeEffect(Schema.fromJsonString(NutritionGoal))(goal);

        const encodedWrite = yield* Schema.encodeEffect(Schema.fromJsonString(JournalWrite))(
          queued,
        );

        yield* Effect.promise(() =>
          db.execAsync(`
            CREATE TABLE food_days (day TEXT PRIMARY KEY, goal TEXT, closed_at TEXT, saved_at TEXT);
            CREATE TABLE food_entries (id TEXT PRIMARY KEY, day TEXT NOT NULL, entry TEXT NOT NULL);
            CREATE TABLE nutrition_goals (applies_from TEXT PRIMARY KEY, goal TEXT NOT NULL);
            CREATE TABLE foods (key TEXT PRIMARY KEY, kind TEXT NOT NULL, barcode TEXT, words TEXT NOT NULL, food TEXT NOT NULL);
            CREATE TABLE eaten_foods (key TEXT PRIMARY KEY);
            CREATE TABLE food_lists (name TEXT PRIMARY KEY, items TEXT NOT NULL, saved_at TEXT NOT NULL);
            CREATE TABLE journal_writes (seq INTEGER PRIMARY KEY AUTOINCREMENT, write TEXT NOT NULL, rejection TEXT);
            PRAGMA user_version = 1;
          `),
        );

        yield* Effect.promise(() =>
          db.runAsync(
            "INSERT INTO foods (key, kind, barcode, words, food) VALUES (?, ?, ?, ?, ?)",
            [
              `catalog:${skyr.barcode}`,
              "CatalogProduct",
              skyr.barcode,
              " skyr ",
              legacyCatalogJson,
            ],
          ),
        );
        yield* Effect.promise(() =>
          db.runAsync("INSERT INTO eaten_foods (key) VALUES (?)", [`catalog:${skyr.barcode}`]),
        );
        yield* Effect.promise(() =>
          db.runAsync("INSERT INTO food_lists (name, items, saved_at) VALUES (?, ?, ?)", [
            "favourites",
            `[${legacyCatalogJson}]`,
            DateTime.formatIso(DateTime.makeUnsafe("2026-12-07T08:00:00.000Z")),
          ]),
        );
        yield* Effect.promise(() =>
          db.runAsync(
            "INSERT INTO food_days (day, goal, closed_at, saved_at) VALUES (?, ?, ?, ?)",
            [
              today,
              encodedGoal,
              null,
              DateTime.formatIso(DateTime.makeUnsafe("2026-12-07T08:00:00.000Z")),
            ],
          ),
        );
        yield* Effect.promise(() =>
          db.runAsync("INSERT INTO food_entries (id, day, entry) VALUES (?, ?, ?)", [
            entry.id,
            today,
            encodedEntry,
          ]),
        );
        yield* Effect.promise(() =>
          db.runAsync("INSERT INTO nutrition_goals (applies_from, goal) VALUES (?, ?)", [
            goal.appliesFrom,
            encodedGoal,
          ]),
        );
        yield* Effect.promise(() =>
          db.runAsync("INSERT INTO journal_writes (write) VALUES (?)", [encodedWrite]),
        );

        const context = yield* Layer.build(foodJournalStoreLayer(Effect.succeed(db)));
        const store = Context.get(context, FoodJournalStore);

        const versionRows = yield* Effect.promise(() => db.getAllAsync("PRAGMA user_version", []));
        assert.strictEqual(versionRows[0]?.["user_version"], 2);

        assert.isTrue(Option.isNone(yield* store.food(foodReferenceOf(skyr))));
        assert.isTrue(Option.isNone(yield* store.ownProduct(skyr.barcode)));
        assert.isTrue(Option.isNone(yield* store.favourites));
        assert.deepStrictEqual(yield* store.searchOwnFoods(["skyr"]), []);

        const day = yield* store.foodDay(today);
        assert.deepStrictEqual(storedIds(day.entries), [entry.id]);
        assert.strictEqual(day.goal?.calories, 2350);
        assert.strictEqual((yield* store.goals).length, 1);
        assert.strictEqual((yield* store.pending).length, 1);
      }),
  );

  it.effect(
    "updates cached today and tomorrow Food Days and removes queued goals when saving a revised goal from today",
    () =>
      Effect.gen(function* () {
        const context = yield* Layer.build(foodJournalStoreLayer(Effect.sync(phoneDatabase)));
        const store = Context.get(context, FoodJournalStore);
        const savedAt = DateTime.makeUnsafe("2026-12-07T08:00:00.000Z");

        const earlierGoal = goalOn(Day.make("2026-11-20"), 2450);
        const queuedGoal = goalOn(tomorrow, 2350);
        const revisedGoal = goalOn(today, 2200);

        yield* store.saveFoodDay(
          foodDayOf({ day: yesterday, entries: [], goal: earlierGoal, closedAt: null }),
          savedAt,
        );
        yield* store.saveFoodDay(
          foodDayOf({ day: today, entries: [], goal: earlierGoal, closedAt: null }),
          savedAt,
        );
        yield* store.saveFoodDay(
          foodDayOf({ day: tomorrow, entries: [], goal: queuedGoal, closedAt: null }),
          savedAt,
        );

        yield* store.saveGoal(revisedGoal);

        const yesterdayCached = yield* store.foodDay(yesterday);
        const todayCached = yield* store.foodDay(today);
        const tomorrowCached = yield* store.foodDay(tomorrow);
        const goals = yield* store.goals;

        assert.strictEqual(yesterdayCached.goal?.calories, 2450);
        assert.strictEqual(todayCached.goal?.calories, 2200);
        assert.strictEqual(tomorrowCached.goal?.calories, 2200);
        assert.deepStrictEqual(
          [...goals]
            .sort((left, right) => left.appliesFrom.localeCompare(right.appliesFrom))
            .map(({ appliesFrom, calories }) => [appliesFrom, calories]),
          [
            ["2026-11-20", 2450],
            ["2026-12-07", 2200],
          ],
        );
      }),
  );

  it.effect("keeps newer Nutrition Goals when saving a historical Food Day", () =>
    Effect.gen(function* () {
      const context = yield* Layer.build(foodJournalStoreLayer(Effect.sync(phoneDatabase)));
      const store = Context.get(context, FoodJournalStore);
      const savedAt = DateTime.makeUnsafe("2026-12-07T08:00:00.000Z");

      const earlierGoal = goalOn(Day.make("2026-11-20"), 2450);
      const todayGoal = goalOn(today, 2200);
      const queuedGoal = goalOn(tomorrow, 2100);

      yield* store.saveGoal(earlierGoal);
      yield* store.saveGoal(todayGoal);
      yield* store.saveGoal(queuedGoal);

      yield* store.saveFoodDay(
        foodDayOf({ day: yesterday, entries: [], goal: earlierGoal, closedAt: null }),
        savedAt,
      );

      const goals = yield* store.goals;

      assert.deepStrictEqual(
        [...goals]
          .sort((left, right) => left.appliesFrom.localeCompare(right.appliesFrom))
          .map(({ appliesFrom, calories }) => [appliesFrom, calories]),
        [
          ["2026-11-20", 2450],
          ["2026-12-07", 2200],
          ["2026-12-08", 2100],
        ],
      );
    }),
  );
});
