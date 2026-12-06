import { implement } from "@body-os/capability";
import {
  FavouritesService,
  FoodDaysService,
  FoodEntriesService,
  NutritionGoalsService,
  ProductsService,
  RecipesService,
} from "@body-os/core/nutrition";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  AddServing,
  CloseFoodDay,
  CreatePersonalProduct,
  CreateRecipe,
  CreateRecipeFromMeal,
  DeleteFoodEntry,
  DeletePersonalProduct,
  DeleteRecipe,
  FindProductByBarcode,
  GetFoodDay,
  ListFavourites,
  ListFoodDays,
  ListRecentFoods,
  ListRecipes,
  LogFood,
  ReopenFoodDay,
  SearchProducts,
  SetFavourite,
  SetMealTime,
  SetNutritionGoal,
  UpdateFoodEntry,
  UpdatePersonalProduct,
  UpdateRecipe,
} from "@body-os/domain/nutrition/nutrition.contracts";
import { Serving } from "@body-os/domain/nutrition/serving";
import { Effect } from "effect";

export const NutritionCapabilities = [
  implement(SearchProducts, ({ query, limit }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.search(user.id, query, limit);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(FindProductByBarcode, ({ barcode }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return { product: yield* products.findByBarcode(user.id, barcode) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(CreatePersonalProduct, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.createPersonalProduct(user.id, input);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(UpdatePersonalProduct, ({ id, ...input }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.updatePersonalProduct(user.id, id, input);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(DeletePersonalProduct, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.deletePersonalProduct(user.id, id);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(AddServing, ({ product, name, amount }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return {
        product: yield* products.addServing(user.id, product, new Serving({ name, amount })),
      };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(SetFavourite, ({ food, favourite }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const favourites = yield* FavouritesService;

      return yield* favourites.setFavourite(user.id, food, favourite);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(ListFavourites, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const favourites = yield* FavouritesService;

      return { favourites: yield* favourites.listFavourites(user.id) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(LogFood, ({ entries }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodEntries = yield* FoodEntriesService;

      return { entries: yield* foodEntries.log(user.id, entries) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(UpdateFoodEntry, ({ id, ...changes }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodEntries = yield* FoodEntriesService;

      return yield* foodEntries.update(user.id, id, changes);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(DeleteFoodEntry, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodEntries = yield* FoodEntriesService;

      return yield* foodEntries.remove(user.id, id);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(SetMealTime, ({ day, meal, eatenAt }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodEntries = yield* FoodEntriesService;

      return { entries: yield* foodEntries.setMealTime(user.id, day, meal, eatenAt) };
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(GetFoodDay, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodDays = yield* FoodDaysService;

      return yield* foodDays.get(user.id, day);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(ListFoodDays, ({ from, to }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodDays = yield* FoodDaysService;

      return { days: yield* foodDays.list(user.id, from, to) };
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(ListRecentFoods, ({ limit }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return { foods: yield* products.listRecent(user.id, limit) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(CloseFoodDay, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodDays = yield* FoodDaysService;

      return yield* foodDays.close(user.id, day);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(ReopenFoodDay, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const foodDays = yield* FoodDaysService;

      return yield* foodDays.reopen(user.id, day);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(SetNutritionGoal, ({ day, ...goal }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const goals = yield* NutritionGoalsService;

      return yield* goals.set(user.id, goal, day);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(CreateRecipe, (details) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const recipes = yield* RecipesService;

      return yield* recipes.create(user.id, details);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(UpdateRecipe, ({ id, ...details }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const recipes = yield* RecipesService;

      return yield* recipes.update(user.id, id, details);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(DeleteRecipe, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const recipes = yield* RecipesService;

      return yield* recipes.remove(user.id, id);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(ListRecipes, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const recipes = yield* RecipesService;

      return { recipes: yield* recipes.list(user.id) };
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(CreateRecipeFromMeal, ({ day, meal, ...input }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const recipes = yield* RecipesService;

      return yield* recipes.createFromMeal(user.id, day, meal, input);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
] as const;
