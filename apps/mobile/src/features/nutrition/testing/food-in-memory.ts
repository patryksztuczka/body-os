import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { DayClosure, foodDayOf } from "@body-os/domain/nutrition/food-day";
import {
  dayOfEatenAt,
  FoodEntry,
  FoodEntryId,
  LoggedServing,
} from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { ProductNotFoundError } from "@body-os/domain/nutrition/nutrition.errors";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Effect } from "effect";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { eatenAtOn } from "../clock.ts";

export const dayAgo = (days: number): Day => dayOf(DateTime.subtract(localNow(), { days }));

export const startingGoal = (calories: number) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    pace: -0.25,
    appliesFrom: Day.make("2026-01-01"),
    setAt: DateTime.makeUnsafe("2026-01-01T08:00:00.000Z"),
    targets: derivedTargets({ calories, proteinPerKilogram: 2, referenceWeight: 82 }),
  });

type EntrySpec = {
  readonly id: string;
  readonly day: Day;
  readonly meal: Meal;
  readonly time: string;
  readonly name: string;
  readonly amount: number;
  readonly kcalPer100: number;
  readonly proteinPer100: number;
  readonly serving?: { readonly name: string; readonly count: number };
};

export const entryOf = (spec: EntrySpec): FoodEntry => {
  const [hours, minutes] = spec.time.split(":").map(Number);

  return new FoodEntry({
    id: FoodEntryId.make(spec.id),
    day: spec.day,
    meal: spec.meal,
    eatenAt: eatenAtOn(spec.day, { hours: hours ?? 0, minutes: minutes ?? 0 }),
    food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
    name: ProductName.make(spec.name),
    brand: null,
    amount: spec.amount,
    serving:
      spec.serving === undefined
        ? null
        : new LoggedServing({
            name: ServingName.make(spec.serving.name),
            count: spec.serving.count,
          }),
    nutritionBasis: "g",
    nutritionValues: new NutritionValues({
      calories: spec.kcalPer100,
      protein: spec.proteinPer100,
      carbohydrates: 10,
      fat: 5,
      sugars: null,
      saturatedFat: null,
      fibre: 2,
      salt: null,
    }),
  });
};

export type FoodCalls = Array<string>;

type FoodStore = {
  entries: ReadonlyArray<FoodEntry>;
  closed: ReadonlyMap<Day, DateTime.Utc>;
};

export const foodInMemory = (
  entries: ReadonlyArray<FoodEntry>,
  goal: NutritionGoal | null,
  calls: FoodCalls = [],
  closed: ReadonlyArray<Day> = [],
): Partial<NutritionClientApi> => {
  const store: FoodStore = {
    entries,
    closed: new Map(closed.map((day) => [day, DateTime.makeUnsafe("2026-12-06T20:00:00.000Z")])),
  };

  return {
    getFoodDay: (day) =>
      Effect.sync(() =>
        foodDayOf({ day, entries: store.entries, goal, closedAt: store.closed.get(day) ?? null }),
      ),
    updateFoodEntry: ({ id, ...changes }) =>
      Effect.sync(() => {
        calls.push(`update ${id} ${JSON.stringify(changes)}`);

        const found = store.entries.find((entry) => entry.id === id) ?? entries[0];

        if (found === undefined) throw new Error("no entry to update");

        const eatenAt = changes.eatenAt ?? found.eatenAt;

        const updated = new FoodEntry({
          id: found.id,
          food: found.food,
          name: found.name,
          brand: found.brand,
          nutritionBasis: found.nutritionBasis,
          nutritionValues: found.nutritionValues,
          amount: changes.amount ?? found.amount,
          serving: changes.amount === undefined ? found.serving : (changes.serving ?? null),
          meal: changes.meal ?? found.meal,
          eatenAt,
          day: dayOfEatenAt(eatenAt),
        });

        store.entries = store.entries.map((entry) => (entry.id === id ? updated : entry));

        return updated;
      }),
    deleteFoodEntry: (id) =>
      Effect.sync(() => {
        calls.push(`delete ${id}`);
        store.entries = store.entries.filter((entry) => entry.id !== id);
      }),
    setMealTime: ({ day, meal, eatenAt }) =>
      Effect.sync(() => {
        calls.push(`meal-time ${day} ${meal} ${DateTime.formatIsoOffset(eatenAt)}`);

        return store.entries.filter((entry) => entry.day === day && entry.meal === meal);
      }),
    closeFoodDay: (day) =>
      Effect.sync(() => {
        calls.push(`close ${day}`);

        const closedAt = DateTime.makeUnsafe("2026-12-06T21:00:00.000Z");

        store.closed = new Map([...store.closed, [day, closedAt]]);

        return new DayClosure({ day, closedAt });
      }),
    reopenFoodDay: (day) =>
      Effect.sync(() => {
        calls.push(`reopen ${day}`);
        store.closed = new Map([...store.closed].filter(([closedDay]) => closedDay !== day));
      }),
    findProductByBarcode: (barcode) => Effect.fail(new ProductNotFoundError({ barcode })),
    listFavourites: Effect.succeed([]),
    setFavourite: ({ favourite }) =>
      Effect.sync(() => {
        calls.push(`favourite ${favourite}`);
      }),
  };
};
