import { Connectivity } from "@body-os/client-runtime/connectivity";
import {
  FoodJournal,
  FoodJournalLayer,
  FoodJournalStore,
  NutritionClient,
  NutritionUnavailableError,
} from "@body-os/client-runtime/nutrition";
import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import { loggedEntryOf, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { FoodEntry, NewFoodEntry } from "@body-os/domain/nutrition/food-entry";
import { FoodDayClosedError } from "@body-os/domain/nutrition/nutrition.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import {
  Context,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";

import { eatenAtOn } from "../clock.ts";
import { productOf } from "../testing/food-in-memory.ts";
import { phoneDatabase } from "../testing/phone-database.ts";
import { foodJournalStoreLayer } from "./food-journal-sqlite.ts";

const today = Day.make("2026-12-07");

const yesterday = Day.make("2026-12-06");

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
});
