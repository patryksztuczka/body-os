import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { amend, applyWrites, JournalWrite } from "./food-journal-write.ts";
import type { QueuedWrite } from "./food-journal-write.ts";

const today = Day.make("2026-12-07");

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const at = (time: string) =>
  DateTime.makeZonedUnsafe(`${today}T${time}:00+01:00`, { timeZone: WARSAW_WINTER });

const skyr = new NutritionValues({
  calories: 63,
  protein: 11,
  carbohydrates: 4,
  fat: 0,
  sugars: null,
  saturatedFat: null,
  fibre: null,
  salt: null,
});

const idOf = (n: number) =>
  FoodEntryId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);

const entry = (n: number, meal: Meal, time: string, amount = 150) =>
  new FoodEntry({
    id: idOf(n),
    day: today,
    meal,
    eatenAt: at(time),
    food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
    name: ProductName.make("Skyr naturalny"),
    brand: null,
    amount,
    serving: null,
    nutritionBasis: "g",
    nutritionValues: skyr,
  });

const logged = (...entries: [FoodEntry, ...Array<FoodEntry>]) =>
  JournalWrite.cases.LogFood.make({ entries });

const queued = (...writes: Array<JournalWrite>): ReadonlyArray<QueuedWrite> =>
  writes.map((write, index) => ({ seq: index + 1, write }));

describe("amend", () => {
  it("cancels a queued Food Entry that is deleted before it was sent", () => {
    const pending = queued(logged(entry(1, "breakfast", "07:55")));

    const amendment = amend(
      pending,
      undefined,
      JournalWrite.cases.DeleteFoodEntry.make({ id: idOf(1) }),
    );

    assert.deepStrictEqual(amendment, { replace: [], remove: [1], append: [] });
  });

  it("keeps the rest of a queued batch when one of its Food Entries is deleted", () => {
    const pending = queued(logged(entry(1, "breakfast", "07:55"), entry(2, "breakfast", "07:56")));

    const amendment = amend(
      pending,
      undefined,
      JournalWrite.cases.DeleteFoodEntry.make({ id: idOf(1) }),
    );

    assert.deepStrictEqual(amendment.remove, []);
    assert.deepStrictEqual(amendment.append, []);
    assert.deepStrictEqual(
      amendment.replace.map(({ seq, write }) => ({
        seq,
        ids: JournalWrite.guards.LogFood(write) ? write.entries.map(({ id }) => id) : [],
      })),
      [{ seq: 1, ids: [idOf(2)] }],
    );
  });

  it("sends the delete after a Food Entry that is already on its way", () => {
    const pending = queued(logged(entry(1, "breakfast", "07:55")));
    const deletion = JournalWrite.cases.DeleteFoodEntry.make({ id: idOf(1) });

    assert.deepStrictEqual(amend(pending, 1, deletion), {
      replace: [],
      remove: [],
      append: [deletion],
    });
  });

  it("folds a change into the queued Food Entry it changes", () => {
    const pending = queued(logged(entry(1, "breakfast", "07:55")));

    const amendment = amend(
      pending,
      undefined,
      JournalWrite.cases.UpdateFoodEntry.make({ id: idOf(1), changes: { amount: 200 } }),
    );

    const [replaced] = amendment.replace;

    assert.strictEqual(replaced?.seq, 1);
    assert.deepStrictEqual(
      replaced !== undefined && JournalWrite.guards.LogFood(replaced.write)
        ? replaced.write.entries.map(({ amount }) => amount)
        : [],
      [200],
    );
  });

  it("queues a change behind a later move of the Meal instead of folding it in", () => {
    const pending = queued(
      logged(entry(1, "breakfast", "07:55")),
      JournalWrite.cases.SetMealTime.make({ day: today, meal: "breakfast", eatenAt: at("08:30") }),
    );

    const change = JournalWrite.cases.UpdateFoodEntry.make({
      id: idOf(1),
      changes: { amount: 200 },
    });

    assert.deepStrictEqual(amend(pending, undefined, change), {
      replace: [],
      remove: [],
      append: [change],
    });
  });
});

describe("applyWrites", () => {
  it("shows queued Food Entries, changes, deletions and a closed Day at once", () => {
    const saved = { entries: [entry(1, "breakfast", "07:55")], closedAt: null };
    const closedAt = DateTime.makeUnsafe("2026-12-07T20:00:00Z");

    const day = applyWrites(today, saved, [
      logged(entry(2, "lunch", "12:40"), entry(3, "lunch", "12:41")),
      JournalWrite.cases.UpdateFoodEntry.make({ id: idOf(2), changes: { amount: 300 } }),
      JournalWrite.cases.DeleteFoodEntry.make({ id: idOf(3) }),
      JournalWrite.cases.CloseFoodDay.make({ day: today, closedAt }),
    ]);

    assert.deepStrictEqual(
      day.entries.map(({ id, amount }) => ({ id, amount })),
      [
        { id: idOf(1), amount: 150 },
        { id: idOf(2), amount: 300 },
      ],
    );
    assert.deepStrictEqual(day.closedAt, closedAt);
  });

  it("keeps the saved Food Entry when a queued one with the same id was already stored", () => {
    const saved = { entries: [entry(1, "breakfast", "07:55", 150)], closedAt: null };

    const day = applyWrites(today, saved, [logged(entry(1, "breakfast", "07:55", 999))]);

    assert.deepStrictEqual(
      day.entries.map(({ amount }) => amount),
      [150],
    );
  });

  it("moves every Food Entry of a Meal by the same shift as the api", () => {
    const saved = {
      entries: [entry(1, "breakfast", "07:55"), entry(2, "breakfast", "08:10")],
      closedAt: null,
    };

    const day = applyWrites(today, saved, [
      JournalWrite.cases.SetMealTime.make({ day: today, meal: "breakfast", eatenAt: at("09:00") }),
    ]);

    assert.deepStrictEqual(
      day.entries.map(({ eatenAt }) => DateTime.formatIso(eatenAt)),
      ["2026-12-07T08:00:00.000Z", "2026-12-07T08:15:00.000Z"],
    );
  });
});
