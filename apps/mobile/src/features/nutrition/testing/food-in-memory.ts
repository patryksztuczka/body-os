import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import {
  ATTRIBUTION,
  Brand,
  Barcode,
  CatalogProduct,
  CatalogSlug,
  isBarcode,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import type { Attribution, CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { brandOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import { DayClosure, foodDayOf } from "@body-os/domain/nutrition/food-day";
import {
  dayOfEatenAt,
  FoodEntry,
  FoodEntryId,
  LoggedServing,
} from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { CatalogSection, FoodSearch } from "@body-os/domain/nutrition/food-search";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import {
  BarcodeTakenError,
  ProductNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { Ingredient, ingredientOfEntry, recipeOf } from "@body-os/domain/nutrition/recipe";
import type { NewIngredient, Recipe, RecipeDetails } from "@body-os/domain/nutrition/recipe";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Effect, Option } from "effect";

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
  readonly barcode?: string;
};

const catalogCodeOf = (code: string): CatalogCode =>
  isBarcode(code) ? code : CatalogSlug.make(code);

export const entryOf = (spec: EntrySpec): FoodEntry => {
  const [hours, minutes] = spec.time.split(":").map(Number);

  return new FoodEntry({
    id: FoodEntryId.make(spec.id),
    day: spec.day,
    meal: spec.meal,
    eatenAt: eatenAtOn(spec.day, { hours: hours ?? 0, minutes: minutes ?? 0 }),
    food: FoodReference.cases.CatalogProduct.make({
      barcode: catalogCodeOf(spec.barcode ?? "5900820000165"),
    }),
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

type ProductSpec = {
  readonly barcode: string;
  readonly name: string;
  readonly brand?: string | null;
  readonly kcalPer100: number;
  readonly proteinPer100: number;
  readonly servings: ReadonlyArray<{ readonly name: string; readonly amount: number }>;
  readonly verified?: boolean;
  readonly attribution?: Attribution;
};

export const productOf = (spec: ProductSpec): CatalogProduct =>
  new CatalogProduct({
    barcode: catalogCodeOf(spec.barcode),
    name: ProductName.make(spec.name),
    brand: spec.brand === undefined || spec.brand === null ? null : Brand.make(spec.brand),
    nutritionBasis: "g",
    nutritionValues: new NutritionValues({
      calories: spec.kcalPer100,
      protein: spec.proteinPer100,
      carbohydrates: 4,
      fat: 2,
      sugars: null,
      saturatedFat: null,
      fibre: null,
      salt: null,
    }),
    servings: spec.servings.map(
      (serving) => new Serving({ name: ServingName.make(serving.name), amount: serving.amount }),
    ),
    verified: spec.verified ?? false,
    attribution: spec.attribution ?? ATTRIBUTION,
  });

export type FoodShelf = {
  readonly recents: ReadonlyArray<RecentFood>;
  readonly catalog: ReadonlyArray<CatalogProduct>;
  readonly recipes?: ReadonlyArray<Recipe>;
  readonly favourites?: ReadonlyArray<Food>;
};

const emptyShelf: FoodShelf = { recents: [], catalog: [] };

export const NEW_RECIPE_ID = RecipeId.make("7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");

export type FoodCalls = Array<string>;

type FoodStore = {
  entries: ReadonlyArray<FoodEntry>;
  personal: ReadonlyArray<PersonalProduct>;
  closed: ReadonlyMap<Day, DateTime.Utc>;
  recipes: ReadonlyArray<Recipe>;
};

const servingText = (serving: LoggedServing | null | undefined) =>
  serving === undefined || serving === null ? "-" : `${serving.name}x${serving.count}`;

export const foodInMemory = (
  entries: ReadonlyArray<FoodEntry>,
  goal: NutritionGoal | null,
  calls: FoodCalls = [],
  closed: ReadonlyArray<Day> = [],
  shelf: FoodShelf = emptyShelf,
): Partial<NutritionClientApi> => {
  const catalog = new Map(shelf.catalog.map((product) => [product.barcode, product]));

  const store: FoodStore = {
    entries,
    personal: [],
    closed: new Map(closed.map((day) => [day, DateTime.makeUnsafe("2026-12-06T20:00:00.000Z")])),
    recipes: shelf.recipes ?? [],
  };

  const ingredientOf = ({ food, amount, serving }: NewIngredient): Ingredient => {
    const product = FoodReference.guards.CatalogProduct(food)
      ? catalog.get(food.barcode)
      : undefined;

    if (product === undefined) throw new Error("only Catalog Products can be ingredients here");

    return new Ingredient({
      food,
      name: product.name,
      brand: product.brand,
      amount,
      serving: serving ?? null,
      nutritionBasis: product.nutritionBasis,
      nutritionValues: product.nutritionValues,
    });
  };

  const saveRecipe = (id: RecipeId, details: RecipeDetails) => {
    const recipe = recipeOf({
      id,
      name: details.name,
      ingredients: details.ingredients.map(ingredientOf),
      cookedWeight: details.cookedWeight,
      servingCount: details.servingCount,
    });

    store.recipes = [...store.recipes.filter((other) => other.id !== id), recipe];

    return recipe;
  };

  const foodOf = (food: FoodReference): Food | undefined => {
    if (FoodReference.guards.Recipe(food)) {
      return store.recipes.find((recipe) => recipe.id === food.id);
    }

    return FoodReference.guards.CatalogProduct(food) ? catalog.get(food.barcode) : undefined;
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
    findProductByBarcode: (barcode) => {
      const found =
        store.personal.find((product) => product.barcode === barcode) ?? catalog.get(barcode);

      return found === undefined
        ? Effect.fail(new ProductNotFoundError({ barcode }))
        : Effect.succeed(found);
    },
    createPersonalProduct: (product) => {
      const barcode = product.barcode ?? null;

      const taken = store.personal.find((owned) => barcode !== null && owned.barcode === barcode);

      if (barcode !== null && taken !== undefined) {
        return Effect.fail(new BarcodeTakenError({ barcode, personalProductId: taken.id }));
      }

      calls.push(`create ${product.name} ${barcode ?? "-"} ${product.nutritionValues.calories}`);

      const created = new PersonalProduct({
        id: PersonalProductId.make(
          `00000000-0000-4000-8000-${String(store.personal.length + 1).padStart(12, "0")}`,
        ),
        barcode,
        name: product.name,
        brand: product.brand ?? null,
        nutritionBasis: product.nutritionBasis,
        nutritionValues: product.nutritionValues,
        servings: product.servings ?? [],
      });

      store.personal = [...store.personal, created];

      return Effect.succeed(created);
    },
    listRecentFoods: Effect.succeed(shelf.recents),
    listRecipes: Effect.sync(() => store.recipes),
    createRecipe: (details) =>
      Effect.sync(() => {
        calls.push(
          `recipe ${details.name} ${details.cookedWeight} ${details.servingCount} ${details.ingredients
            .map(({ amount, serving }) => `${amount}${servingText(serving)}`)
            .join(",")}`,
        );

        return saveRecipe(NEW_RECIPE_ID, details);
      }),
    createRecipeFromMeal: ({ day, meal, name, cookedWeight, servingCount }) =>
      Effect.sync(() => {
        calls.push(`recipe-from-meal ${day} ${meal} ${name} ${cookedWeight} ${servingCount}`);

        const recipe = recipeOf({
          id: NEW_RECIPE_ID,
          name,
          ingredients: store.entries
            .filter((entry) => entry.day === day && entry.meal === meal)
            .map(ingredientOfEntry),
          cookedWeight: cookedWeight ?? 1,
          servingCount: servingCount ?? 1,
        });

        store.recipes = [...store.recipes, recipe];

        return recipe;
      }),
    updateRecipe: ({ id, ...details }) =>
      Effect.sync(() => {
        calls.push(`update-recipe ${id} ${details.name} ${details.cookedWeight}`);

        return saveRecipe(id, details);
      }),
    deleteRecipe: (id) =>
      Effect.sync(() => {
        calls.push(`delete-recipe ${id}`);
        store.recipes = store.recipes.filter((recipe) => recipe.id !== id);
      }),
    searchProducts: (query) =>
      Effect.sync(() => {
        const found = shelf.catalog.filter((product) =>
          product.name.toLowerCase().includes(query.toLowerCase()),
        );

        return new FoodSearch({
          query,
          sections: [new CatalogSection({ count: found.length, products: found })],
        });
      }),
    logFood: (logged) =>
      Effect.forEach(logged, (entry) => {
        const barcode = FoodReference.guards.CatalogProduct(entry.food)
          ? entry.food.barcode
          : Barcode.make("0000000000000");

        const product = Option.fromNullishOr(foodOf(entry.food));

        if (Option.isNone(product) || entry.eatenAt === undefined || entry.meal === undefined) {
          return Effect.fail(new ProductNotFoundError({ barcode }));
        }

        calls.push(
          `log ${entry.meal} ${DateTime.formatIsoOffset(entry.eatenAt)} ${entry.amount} ${servingText(entry.serving)}`,
        );

        const created = new FoodEntry({
          id: entry.id,
          food: entry.food,
          name: product.value.name,
          brand: brandOf(product.value),
          nutritionBasis: product.value.nutritionBasis,
          nutritionValues: product.value.nutritionValues,
          amount: entry.amount,
          serving: entry.serving ?? null,
          meal: entry.meal,
          eatenAt: entry.eatenAt,
          day: dayOfEatenAt(entry.eatenAt),
        });

        store.entries = [...store.entries, created];

        return Effect.succeed(created);
      }),
    listFavourites: Effect.succeed(shelf.favourites ?? []),
    setFavourite: ({ favourite }) =>
      Effect.sync(() => {
        calls.push(`favourite ${favourite}`);
      }),
  };
};
