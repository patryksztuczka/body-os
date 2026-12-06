import { UserId } from "@body-os/domain/identity/user";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { Food } from "@body-os/domain/nutrition/food";
import { DayClosure } from "@body-os/domain/nutrition/food-day";
import {
  FoodEntry,
  foodEntryFields,
  FoodEntryId,
  LoggedServing,
} from "@body-os/domain/nutrition/food-entry";
import type { NewFoodEntry } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { FoodDayClosedError } from "@body-os/domain/nutrition/nutrition.errors";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Ingredient, recipeOf } from "@body-os/domain/nutrition/recipe";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { DayClosureStore } from "./day-closure.store.ts";
import { FoodEntriesService } from "./food-entries.service.ts";
import { FoodEntryStore } from "./food-entry.store.ts";
import type { FoodEntryStoreApi } from "./food-entry.store.ts";
import { ProductsService } from "./products.service.ts";

const alice = UserId.make("user-alice");

const today = Day.make("2026-12-06");

const warsaw = (time: string, day: string = today) =>
  DateTime.makeZonedUnsafe(`${day}T${time}:00+01:00`, {
    timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
  });

const id = (n: number) =>
  FoodEntryId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);

const twarogBarcode = Barcode.make("5900820000165");

const correctedTwarog = new PersonalProduct({
  id: PersonalProductId.make("8b0c3f0e-6f1a-4c55-9a43-5d1c2e1f0a11"),
  barcode: twarogBarcode,
  name: ProductName.make("Twaróg półtłusty"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({
    calories: 133,
    protein: 18,
    carbohydrates: 3.5,
    fat: 4,
    sugars: 3.5,
    saturatedFat: 2.5,
    fibre: null,
    salt: 0.1,
  }),
  servings: [],
});

const twarog = FoodReference.cases.CatalogProduct.make({ barcode: twarogBarcode });

const logged = (n: number, eatenAt: DateTime.Zoned, amount = 200) =>
  new FoodEntry({
    id: id(n),
    day: Day.make(DateTime.formatIsoDate(eatenAt)),
    meal: "dinner",
    eatenAt,
    food: twarog,
    name: correctedTwarog.name,
    brand: correctedTwarog.brand,
    amount,
    serving: null,
    nutritionBasis: "g",
    nutritionValues: correctedTwarog.nutritionValues,
  });

const scenario = (options: {
  readonly stored?: ReadonlyArray<FoodEntry>;
  readonly closed?: ReadonlyArray<Day>;
  readonly food?: Food;
}) => {
  const calls: Array<string> = [];
  const inserted: Array<FoodEntry> = [];
  const updated: Array<FoodEntry> = [];
  const stored = options.stored ?? [];

  const entries: Partial<FoodEntryStoreApi> = {
    findByIds: (_userId, ids) =>
      Effect.succeed([...stored, ...inserted].filter((entry) => ids.includes(entry.id))),
    insert: (_userId, created) =>
      Effect.sync(() => {
        inserted.push(...created);
      }),
    update: (_userId, changed) =>
      Effect.sync(() => {
        updated.push(...changed);
      }),
    remove: (_userId, removed) =>
      Effect.sync(() => {
        calls.push(`remove ${removed}`);
      }),
    listBetween: (_userId, from, to) =>
      Effect.succeed(stored.filter((entry) => entry.day >= from && entry.day <= to)),
  };

  return {
    calls,
    inserted,
    updated,
    layer: FoodEntriesService.layer.pipe(
      Layer.provide(Layer.mock(FoodEntryStore)(entries)),
      Layer.provide(
        Layer.mock(DayClosureStore)({
          listBetween: (_userId, from, to) =>
            Effect.succeed(
              (options.closed ?? [])
                .filter((day) => day >= from && day <= to)
                .map(
                  (day) =>
                    new DayClosure({ day, closedAt: DateTime.makeUnsafe(`${day}T21:00:00Z`) }),
                ),
            ),
        }),
      ),
      Layer.provide(
        Layer.mock(ProductsService)({
          findFood: (_userId, product) =>
            Effect.sync(() => {
              calls.push(`find ${product._tag}`);

              return options.food ?? correctedTwarog;
            }),
        }),
      ),
    ),
  };
};

const newEntry = (n: number, fields: Partial<NewFoodEntry> = {}): NewFoodEntry => ({
  id: id(n),
  food: twarog,
  amount: 200,
  ...fields,
});

describe("FoodEntriesService.log", () => {
  it.effect("snapshots the product it resolved, at now in UTC and the Meal of the hour", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T18:30:00.000Z"));
      const test = scenario({});
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const [entry] = yield* service.log(alice, [newEntry(1)]);

      assert.deepStrictEqual(
        [
          entry?.day,
          entry?.meal,
          entry === undefined ? null : DateTime.formatIsoZoned(entry.eatenAt),
          entry?.food,
          entry?.name,
          entry?.nutritionValues.calories,
        ],
        [
          today,
          "dinner",
          "2026-12-06T18:30:00.000+00:00",
          FoodReference.cases.PersonalProduct.make({ id: correctedTwarog.id }),
          "Twaróg półtłusty",
          133,
        ],
      );
    }),
  );

  it.effect("snapshots a Recipe's values per 100 g of the cooked dish, with no brand", () =>
    Effect.gen(function* () {
      const twarogPasta = recipeOf({
        id: RecipeId.make("6f1c0c1e-2d3b-4f5a-9b6c-7d8e9f0a1b2c"),
        name: ProductName.make("Makaron z twarogiem"),
        ingredients: [
          new Ingredient({
            food: twarog,
            name: correctedTwarog.name,
            brand: correctedTwarog.brand,
            amount: 400,
            serving: null,
            nutritionBasis: "g",
            nutritionValues: correctedTwarog.nutritionValues,
          }),
        ],
        cookedWeight: 800,
        servingCount: 2,
      });

      const recipe = FoodReference.cases.Recipe.make({ id: twarogPasta.id });
      const test = scenario({ food: twarogPasta });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const [entry] = yield* service.log(alice, [
        newEntry(1, {
          food: recipe,
          amount: 400,
          serving: new LoggedServing({ name: ServingName.make("Porcja"), count: 1 }),
          eatenAt: warsaw("19:00"),
        }),
      ]);

      assert.deepStrictEqual(
        [entry?.food, entry?.name, entry?.brand, entry?.nutritionValues.calories],
        [recipe, "Makaron z twarogiem", null, 66.5],
      );
    }),
  );

  it.effect("dates an entry by its local date and keeps the Meal the caller chose", () =>
    Effect.gen(function* () {
      const test = scenario({});
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));
      const serving = new LoggedServing({ name: ServingName.make("Opakowanie"), count: 1.5 });

      const [late, chosen] = yield* service.log(alice, [
        newEntry(1, { eatenAt: warsaw("00:30", "2026-12-07") }),
        newEntry(2, { eatenAt: warsaw("13:00"), meal: "snack", amount: 300, serving }),
      ]);

      assert.deepStrictEqual(
        [late?.day, late?.meal, chosen?.day, chosen?.meal, chosen?.serving?.count],
        ["2026-12-07", "snack", today, "snack", 1.5],
      );
    }),
  );

  it.effect("returns the stored entry for an id it already holds and logs nothing again", () =>
    Effect.gen(function* () {
      const stored = logged(1, warsaw("19:30"));
      const test = scenario({ stored: [stored], closed: [today] });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const entries = yield* service.log(alice, [newEntry(1, { amount: 999 })]);

      assert.deepStrictEqual(
        entries.map(({ amount }) => amount),
        [200],
      );
      assert.deepStrictEqual(test.calls, []);
      assert.deepStrictEqual(test.inserted, []);
    }),
  );

  it.effect("refuses a new entry on a Full Day and logs none of the batch", () =>
    Effect.gen(function* () {
      const test = scenario({ closed: [today] });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const error = yield* Effect.flip(
        service.log(alice, [
          newEntry(1, { eatenAt: warsaw("08:00", "2026-12-07") }),
          newEntry(2, { eatenAt: warsaw("19:30") }),
        ]),
      );

      assert.deepStrictEqual(error, new FoodDayClosedError({ day: today }));
      assert.deepStrictEqual(test.inserted, []);
    }),
  );
});

describe("FoodEntriesService.update", () => {
  it.effect("moves an entry to another Day and drops the Serving when only grams come", () =>
    Effect.gen(function* () {
      const stored = new FoodEntry({
        ...foodEntryFields(logged(1, warsaw("19:30"), 300)),
        serving: new LoggedServing({ name: ServingName.make("Opakowanie"), count: 1.5 }),
      });

      const test = scenario({ stored: [stored] });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const moved = yield* service.update(alice, stored.id, {
        eatenAt: warsaw("21:00", "2026-12-05"),
      });

      const regrammed = yield* service.update(alice, stored.id, { amount: 250 });

      assert.deepStrictEqual(
        [moved.day, moved.meal, moved.amount, moved.serving?.count],
        ["2026-12-05", "dinner", 300, 1.5],
      );
      assert.deepStrictEqual([regrammed.amount, regrammed.serving], [250, null]);
    }),
  );

  it.effect("refuses to move an entry onto a Full Day and names a missing entry", () =>
    Effect.gen(function* () {
      const stored = logged(1, warsaw("19:30"));
      const test = scenario({ stored: [stored], closed: [Day.make("2026-12-05")] });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const closed = yield* Effect.flip(
        service.update(alice, stored.id, { eatenAt: warsaw("21:00", "2026-12-05") }),
      );

      const missing = yield* Effect.flip(service.update(alice, id(9), { meal: "lunch" }));

      assert.deepStrictEqual(
        [closed._tag, missing._tag],
        ["FoodDayClosedError", "FoodEntryNotFoundError"],
      );
      assert.deepStrictEqual(test.updated, []);
    }),
  );
});

describe("FoodEntriesService.remove", () => {
  it.effect("removes nothing and succeeds when the entry is already gone", () =>
    Effect.gen(function* () {
      const test = scenario({});
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      yield* service.remove(alice, id(1));

      assert.deepStrictEqual(test.calls, []);
    }),
  );
});

describe("FoodEntriesService.setMealTime", () => {
  const meal = [logged(1, warsaw("19:30")), logged(2, warsaw("19:45")), logged(3, warsaw("21:00"))];

  it.effect("moves every entry of the Meal by the same span", () =>
    Effect.gen(function* () {
      const test = scenario({ stored: meal });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const moved = yield* service.setMealTime(alice, today, "dinner", warsaw("18:00"));

      assert.deepStrictEqual(
        moved.map(({ eatenAt }) => DateTime.formatIsoZoned(eatenAt)),
        [
          "2026-12-06T18:00:00.000+01:00",
          "2026-12-06T18:15:00.000+01:00",
          "2026-12-06T19:30:00.000+01:00",
        ],
      );
      assert.lengthOf(test.updated, 3);
    }),
  );

  it.effect("refuses a time that would push an entry past midnight, and an empty Meal", () =>
    Effect.gen(function* () {
      const test = scenario({ stored: meal });
      const service = yield* FoodEntriesService.pipe(Effect.provide(test.layer));

      const late = yield* Effect.flip(service.setMealTime(alice, today, "dinner", warsaw("23:00")));

      const otherDay = yield* Effect.flip(
        service.setMealTime(alice, today, "dinner", warsaw("08:00", "2026-12-07")),
      );

      const empty = yield* Effect.flip(service.setMealTime(alice, today, "lunch", warsaw("13:00")));

      assert.deepStrictEqual(
        [late._tag, otherDay._tag, empty._tag],
        ["EatenAtOutsideDayError", "EatenAtOutsideDayError", "MealNotFoundError"],
      );
      assert.deepStrictEqual(test.updated, []);
    }),
  );
});
