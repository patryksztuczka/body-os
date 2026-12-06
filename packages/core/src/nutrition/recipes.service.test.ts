import { UserId } from "@body-os/domain/identity/user";
import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { recipeOf } from "@body-os/domain/nutrition/recipe";
import type { Ingredient } from "@body-os/domain/nutrition/recipe";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";

import { FoodEntryStore } from "./food-entry.store.ts";
import { ProductsService } from "./products.service.ts";
import { RecipeStore } from "./recipe.store.ts";
import type { RecipeRecord } from "./recipe.store.ts";
import { RecipesService } from "./recipes.service.ts";

const alice = UserId.make("user-alice");

const recipeId = RecipeId.make("6f1c0c1e-2d3b-4f5a-9b6c-7d8e9f0a1b2c");

const values = (calories: number, protein: number) =>
  new NutritionValues({
    calories,
    protein,
    carbohydrates: 0,
    fat: 0,
    sugars: null,
    saturatedFat: null,
    fibre: null,
    salt: null,
  });

const product = (n: number, name: string, calories: number, protein: number) =>
  new PersonalProduct({
    id: PersonalProductId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
    barcode: null,
    name: ProductName.make(name),
    brand: null,
    nutritionBasis: "g",
    nutritionValues: values(calories, protein),
    servings: [],
  });

const chicken = product(1, "Pierś z kurczaka", 98, 23.5);

const rice = product(2, "Ryż basmati", 350, 7);

const referenceOf = ({ id }: PersonalProduct) => FoodReference.cases.PersonalProduct.make({ id });

const scenario = (options: {
  readonly products: ReadonlyArray<PersonalProduct>;
  readonly ingredients?: ReadonlyArray<Ingredient>;
  readonly entries?: ReadonlyArray<FoodEntry>;
}) => {
  const saved: Array<RecipeRecord> = [];

  const stored = (record: RecipeRecord) =>
    recipeOf({
      id: recipeId,
      name: record.name,
      ingredients: record.ingredients,
      cookedWeight: record.cookedWeight,
      servingCount: record.servingCount,
    });

  return {
    saved,
    layer: RecipesService.layer.pipe(
      Layer.provide(
        Layer.mock(RecipeStore)({
          findByIds: () =>
            Effect.succeed(
              options.ingredients === undefined
                ? []
                : [
                    recipeOf({
                      id: recipeId,
                      name: ProductName.make("Kurczak z ryżem"),
                      ingredients: options.ingredients,
                      cookedWeight: 1000,
                      servingCount: 2,
                    }),
                  ],
            ),
          insert: (record) =>
            Effect.sync(() => {
              saved.push(record);

              return stored(record);
            }),
          replace: (_id, record) =>
            Effect.sync(() => {
              saved.push(record);

              return Option.some(stored(record));
            }),
        }),
      ),
      Layer.provide(
        Layer.mock(ProductsService)({
          findFood: (_userId, food) =>
            Effect.succeed(
              options.products.find(
                (found) => FoodReference.guards.PersonalProduct(food) && found.id === food.id,
              ) ?? chicken,
            ),
        }),
      ),
      Layer.provide(
        Layer.mock(FoodEntryStore)({
          listBetween: () => Effect.succeed(options.entries ?? []),
        }),
      ),
    ),
  };
};

describe("RecipesService.create", () => {
  it.effect("snapshots each Ingredient's Food and refuses a Cooked Weight too light for them", () =>
    Effect.gen(function* () {
      const test = scenario({ products: [chicken, rice] });
      const recipes = yield* RecipesService.pipe(Effect.provide(test.layer));

      const created = yield* recipes.create(alice, {
        name: ProductName.make("Kurczak z ryżem"),
        ingredients: [
          { food: referenceOf(chicken), amount: 480 },
          { food: referenceOf(rice), amount: 220 },
        ],
        cookedWeight: 1000,
        servingCount: 2,
      });

      const refused = yield* Effect.flip(
        recipes.create(alice, {
          name: ProductName.make("Kurczak z ryżem"),
          ingredients: [{ food: referenceOf(rice), amount: 220 }],
          cookedWeight: 50,
          servingCount: 1,
        }),
      );

      assert.deepStrictEqual(
        created.ingredients.map(({ name, nutritionValues }) => [name, nutritionValues.calories]),
        [
          ["Pierś z kurczaka", 98],
          ["Ryż basmati", 350],
        ],
      );
      assert.strictEqual(created.servingIntake.calories, 620);
      assert.strictEqual(refused._tag, "CookedWeightTooLowError");
      assert.strictEqual(test.saved.length, 1);
    }),
  );
});

describe("RecipesService.update", () => {
  it.effect("keeps the snapshot of a Food already in the Recipe and takes a new one's now", () =>
    Effect.gen(function* () {
      const before = scenario({ products: [chicken] });

      const created = yield* RecipesService.pipe(
        Effect.flatMap((recipes) =>
          recipes.create(alice, {
            name: ProductName.make("Kurczak z ryżem"),
            ingredients: [{ food: referenceOf(chicken), amount: 480 }],
            cookedWeight: 1000,
            servingCount: 2,
          }),
        ),
        Effect.provide(before.layer),
      );

      const leanerChicken = product(1, "Pierś z kurczaka", 90, 23);
      const test = scenario({ products: [leanerChicken, rice], ingredients: created.ingredients });
      const recipes = yield* RecipesService.pipe(Effect.provide(test.layer));

      const updated = yield* recipes.update(alice, recipeId, {
        name: ProductName.make("Kurczak z ryżem"),
        ingredients: [
          { food: referenceOf(chicken), amount: 500 },
          { food: referenceOf(rice), amount: 220 },
        ],
        cookedWeight: 1260,
        servingCount: 3,
      });

      assert.deepStrictEqual(
        updated.ingredients.map(({ amount, nutritionValues }) => [
          amount,
          nutritionValues.calories,
        ]),
        [
          [500, 98],
          [220, 350],
        ],
      );
    }),
  );
});

describe("RecipesService.createFromMeal", () => {
  const eatenAt = (time: string) =>
    DateTime.makeZonedUnsafe(`2026-12-06T${time}:00+01:00`, {
      timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
    });

  const entry = (n: number, time: string, meal: "lunch" | "dinner", amount: number) =>
    new FoodEntry({
      id: FoodEntryId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
      day: Day.make("2026-12-06"),
      meal,
      eatenAt: eatenAt(time),
      food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
      name: ProductName.make(`Produkt ${n}`),
      brand: null,
      amount,
      serving: null,
      nutritionBasis: "g",
      nutritionValues: values(100, 10),
    });

  it.effect("makes the Meal's entries its Ingredients, one Serving of their whole weight", () =>
    Effect.gen(function* () {
      const test = scenario({
        products: [],
        entries: [
          entry(1, "13:10", "lunch", 200),
          entry(2, "13:00", "lunch", 300),
          entry(3, "19:00", "dinner", 150),
        ],
      });

      const recipes = yield* RecipesService.pipe(Effect.provide(test.layer));

      const created = yield* recipes.createFromMeal(alice, Day.make("2026-12-06"), "lunch", {
        name: ProductName.make("Obiad"),
      });

      const missing = yield* Effect.flip(
        recipes.createFromMeal(alice, Day.make("2026-12-06"), "breakfast", {
          name: ProductName.make("Śniadanie"),
        }),
      );

      assert.deepStrictEqual(
        created.ingredients.map(({ name, amount }) => [name, amount]),
        [
          ["Produkt 2", 300],
          ["Produkt 1", 200],
        ],
      );
      assert.deepStrictEqual([created.cookedWeight, created.servingCount], [500, 1]);
      assert.strictEqual(missing._tag, "MealNotFoundError");
    }),
  );
});
