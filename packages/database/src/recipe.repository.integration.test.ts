import { FavouriteStore, RecipeStore } from "@body-os/core/nutrition";
import type { RecipeRecord } from "@body-os/core/nutrition";
import type { UserId } from "@body-os/domain/identity/user";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Ingredient } from "@body-os/domain/nutrition/recipe";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";

import { FavouriteRepository } from "./favourite.repository.ts";
import { RecipeRepository } from "./recipe.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const RecipesOnPostgres = Layer.mergeAll(RecipeRepository.layer, FavouriteRepository.layer).pipe(
  Layer.provideMerge(PgTestLayer),
);

const savedAt = DateTime.makeUnsafe("2026-12-01T12:00:00.000Z");

const values = (calories: number) =>
  new NutritionValues({
    calories,
    protein: 10,
    carbohydrates: 4,
    fat: 2.5,
    sugars: 4,
    saturatedFat: null,
    fibre: null,
    salt: 0.1,
  });

const twarog = new Ingredient({
  food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
  name: ProductName.make("Twaróg półtłusty"),
  brand: Brand.make("Piątnica"),
  amount: 300,
  serving: new LoggedServing({ name: ServingName.make("Opakowanie"), count: 1.5 }),
  nutritionBasis: "g",
  nutritionValues: values(133),
});

const homemade = new Ingredient({
  food: FoodReference.cases.PersonalProduct.make({
    id: PersonalProductId.make("8b0c3f0e-6f1a-4c55-9a43-5d1c2e1f0a11"),
  }),
  name: ProductName.make("Jogurt domowy"),
  brand: null,
  amount: 200,
  serving: null,
  nutritionBasis: "ml",
  nutritionValues: values(60),
});

const sauce = new Ingredient({
  food: FoodReference.cases.Recipe.make({
    id: RecipeId.make("6f1c0c1e-2d3b-4f5a-9b6c-7d8e9f0a1b2c"),
  }),
  name: ProductName.make("Sos pomidorowy"),
  brand: null,
  amount: 100,
  serving: null,
  nutritionBasis: "g",
  nutritionValues: values(80),
});

const record = (
  userId: UserId,
  name: string,
  ingredients: ReadonlyArray<Ingredient> = [twarog, homemade, sauce],
): RecipeRecord => ({
  userId,
  name: ProductName.make(name),
  ingredients,
  cookedWeight: 600,
  servingCount: 3,
  savedAt,
});

describe("RecipeRepository", () => {
  layer(RecipesOnPostgres)((it) => {
    it.effect("stores a Recipe's Ingredients of every kind of Food, in order, for its User", () =>
      Effect.gen(function* () {
        const store = yield* RecipeStore;
        const userId = yield* insertUser("user-recipes");

        const created = yield* store.insert(record(userId, "Zapiekanka"));
        const [found] = yield* store.findByIds(userId, [created.id]);

        const othersView = yield* store.findByIds(yield* insertUser("user-recipes-other"), [
          created.id,
        ]);

        assert.deepStrictEqual(found, created);
        assert.deepStrictEqual(created.ingredients, [twarog, homemade, sauce]);
        assert.deepStrictEqual(othersView, []);
        assert.deepStrictEqual(
          created.servings.map(({ amount }) => amount),
          [200],
        );
      }),
    );

    it.effect("replaces a Recipe's Ingredients and removes it with its Favourite", () =>
      Effect.gen(function* () {
        const store = yield* RecipeStore;
        const favourites = yield* FavouriteStore;
        const userId = yield* insertUser("user-recipe-changes");
        const created = yield* store.insert(record(userId, "Leczo"));
        const reference = FoodReference.cases.Recipe.make({ id: created.id });

        yield* favourites.add(userId, reference, savedAt);

        const replaced = yield* store.replace(created.id, record(userId, "Leczo z ryżem", [sauce]));
        const starred = yield* favourites.list(userId);
        const removed = yield* store.remove(userId, created.id);
        const removedAgain = yield* store.remove(userId, created.id);

        assert.deepStrictEqual(
          Option.map(replaced, ({ name, ingredients }) => [name, ingredients.length]),
          Option.some(["Leczo z ryżem", 1]),
        );
        assert.deepStrictEqual(starred, [reference]);
        assert.deepStrictEqual([removed, removedAgain], [true, false]);
        assert.deepStrictEqual(yield* favourites.list(userId), []);
        assert.deepStrictEqual(yield* store.list(userId), []);
      }),
    );

    it.effect("searches only the User's Recipes, by word prefix and despite a typo", () =>
      Effect.gen(function* () {
        const store = yield* RecipeStore;
        const userId = yield* insertUser("user-recipe-search");

        yield* store.insert(record(userId, "Kurczak z ryżem"));
        yield* store.insert(record(userId, "Owsianka proteinowa"));
        yield* store.insert(record(yield* insertUser("user-recipe-search-other"), "Kurczak curry"));

        const prefixed = yield* store.search(userId, ["kurcz", "ryz"], "prefix", 10);
        const similar = yield* store.search(userId, ["owsinka"], "similar", 10);

        assert.deepStrictEqual(
          [prefixed.count, prefixed.recipes.map(({ name }) => name)],
          [1, ["Kurczak z ryżem"]],
        );
        assert.deepStrictEqual(
          similar.recipes.map(({ name }) => name),
          ["Owsianka proteinowa"],
        );
      }),
    );
  });
});
