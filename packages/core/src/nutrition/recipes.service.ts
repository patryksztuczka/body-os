import type { UserId } from "@body-os/domain/identity/user";
import type { ProductName } from "@body-os/domain/nutrition/catalog-product";
import { brandOf, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { isSameFood } from "@body-os/domain/nutrition/food-reference";
import type { RecipeId } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { MealNotFoundError, RecipeNotFoundError } from "@body-os/domain/nutrition/nutrition.errors";
import type { CookedWeightTooLowError } from "@body-os/domain/nutrition/nutrition.errors";
import {
  checkCookedWeight,
  defaultCookedWeight,
  Ingredient,
  ingredientFields,
  ingredientOfEntry,
} from "@body-os/domain/nutrition/recipe";
import type { NewIngredient, Recipe, RecipeDetails } from "@body-os/domain/nutrition/recipe";
import type { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, Context, DateTime, Effect, Layer, Option, Order } from "effect";

import { FoodEntryStore } from "./food-entry.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";
import { ProductsService } from "./products.service.ts";
import type { FoodLookupError, ProductsStorageError } from "./products.service.ts";
import { RecipeStore } from "./recipe.store.ts";

export interface RecipeFromMeal {
  readonly name: ProductName;
  readonly cookedWeight?: number | undefined;
  readonly servingCount?: number | undefined;
}

export interface RecipesServiceApi {
  readonly create: (
    userId: UserId,
    details: RecipeDetails,
  ) => Effect.Effect<Recipe, CookedWeightTooLowError | FoodLookupError | ProductsStorageError>;
  readonly update: (
    userId: UserId,
    id: RecipeId,
    details: RecipeDetails,
  ) => Effect.Effect<
    Recipe,
    RecipeNotFoundError | CookedWeightTooLowError | FoodLookupError | ProductsStorageError
  >;
  readonly remove: (
    userId: UserId,
    id: RecipeId,
  ) => Effect.Effect<void, RecipeNotFoundError | NutritionStorageError>;
  readonly list: (userId: UserId) => Effect.Effect<ReadonlyArray<Recipe>, NutritionStorageError>;
  readonly createFromMeal: (
    userId: UserId,
    day: Day,
    meal: Meal,
    input: RecipeFromMeal,
  ) => Effect.Effect<Recipe, MealNotFoundError | CookedWeightTooLowError | NutritionStorageError>;
}

const byEatenAt = Order.mapInput(
  DateTime.Order,
  (entry: { readonly eatenAt: DateTime.Zoned }) => entry.eatenAt,
);

export class RecipesService extends Context.Service<RecipesService, RecipesServiceApi>()(
  "body-os/core/nutrition/RecipesService",
  {
    make: Effect.gen(function* () {
      const recipes = yield* RecipeStore;
      const products = yield* ProductsService;
      const entries = yield* FoodEntryStore;

      const ingredientOf = Effect.fn("RecipesService.ingredientOf")(function* (
        userId: UserId,
        input: NewIngredient,
        kept: ReadonlyArray<Ingredient>,
      ) {
        const serving = input.serving ?? null;
        const known = kept.find(({ food }) => isSameFood(food, input.food));

        if (known !== undefined) {
          return new Ingredient({ ...ingredientFields(known), amount: input.amount, serving });
        }

        const food = yield* products.findFood(userId, input.food);

        return new Ingredient({
          food: foodReferenceOf(food),
          name: food.name,
          brand: brandOf(food),
          amount: input.amount,
          serving,
          nutritionBasis: food.nutritionBasis,
          nutritionValues: food.nutritionValues,
        });
      });

      const recordOf = Effect.fn("RecipesService.recordOf")(function* (
        userId: UserId,
        details: RecipeDetails,
        kept: ReadonlyArray<Ingredient>,
      ) {
        const ingredients = yield* Effect.forEach(details.ingredients, (input) =>
          ingredientOf(userId, input, kept),
        );

        yield* Effect.fromResult(checkCookedWeight(ingredients, details.cookedWeight));

        return {
          userId,
          name: details.name,
          ingredients,
          cookedWeight: details.cookedWeight,
          servingCount: details.servingCount,
          savedAt: yield* DateTime.now,
        };
      });

      const findRecipe = Effect.fn("RecipesService.findRecipe")(function* (
        userId: UserId,
        id: RecipeId,
      ) {
        const recipe = Arr.head(yield* recipes.findByIds(userId, [id]));

        if (Option.isNone(recipe)) {
          return yield* new RecipeNotFoundError({ id });
        }

        return recipe.value;
      });

      const create = Effect.fn("RecipesService.create")(function* (
        userId: UserId,
        details: RecipeDetails,
      ) {
        return yield* recipes.insert(yield* recordOf(userId, details, []));
      });

      const update = Effect.fn("RecipesService.update")(function* (
        userId: UserId,
        id: RecipeId,
        details: RecipeDetails,
      ) {
        const current = yield* findRecipe(userId, id);

        const replaced = yield* recipes.replace(
          id,
          yield* recordOf(userId, details, current.ingredients),
        );

        if (Option.isNone(replaced)) {
          return yield* new RecipeNotFoundError({ id });
        }

        return replaced.value;
      });

      const remove = Effect.fn("RecipesService.remove")(function* (userId: UserId, id: RecipeId) {
        const removed = yield* recipes.remove(userId, id);

        if (!removed) {
          return yield* new RecipeNotFoundError({ id });
        }
      });

      const list = Effect.fn("RecipesService.list")(function* (userId: UserId) {
        return yield* recipes.list(userId);
      });

      const createFromMeal = Effect.fn("RecipesService.createFromMeal")(function* (
        userId: UserId,
        day: Day,
        meal: Meal,
        input: RecipeFromMeal,
      ) {
        const mealEntries = Arr.sort(
          (yield* entries.listBetween(userId, day, day)).filter((entry) => entry.meal === meal),
          byEatenAt,
        );

        if (!Arr.isReadonlyArrayNonEmpty(mealEntries)) {
          return yield* new MealNotFoundError({ day, meal });
        }

        const ingredients = mealEntries.map(ingredientOfEntry);
        const cookedWeight = input.cookedWeight ?? defaultCookedWeight(ingredients);

        yield* Effect.fromResult(checkCookedWeight(ingredients, cookedWeight));

        return yield* recipes.insert({
          userId,
          name: input.name,
          ingredients,
          cookedWeight,
          servingCount: input.servingCount ?? 1,
          savedAt: yield* DateTime.now,
        });
      });

      return { create, update, remove, list, createFromMeal };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
