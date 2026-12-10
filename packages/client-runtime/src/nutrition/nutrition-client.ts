import { Api } from "@body-os/domain/api";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import type { Food } from "@body-os/domain/nutrition/food";
import type { DayClosure, FoodDay } from "@body-os/domain/nutrition/food-day";
import type {
  FoodEntry,
  FoodEntryChanges,
  FoodEntryId,
  NewFoodEntry,
} from "@body-os/domain/nutrition/food-entry";
import type { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import type { FoodSearch, SearchQuery } from "@body-os/domain/nutrition/food-search";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { NewNutritionGoal, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type {
  BarcodeTakenError,
  CookedWeightTooLowError,
  EatenAtOutsideDayError,
  FoodDayClosedError,
  FoodDayEmptyError,
  FoodEntryNotFoundError,
  MealNotFoundError,
  NutritionValuesInconsistentError,
  PersonalProductNotFoundError,
  ProductNotFoundError,
  RecipeNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type {
  NewPersonalProduct,
  PersonalProduct,
  PersonalProductDetails,
  PersonalProductId,
} from "@body-os/domain/nutrition/personal-product";
import type { Product, ProductReference } from "@body-os/domain/nutrition/product";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import type { Recipe, RecipeDetails } from "@body-os/domain/nutrition/recipe";
import type { ServingName } from "@body-os/domain/nutrition/serving";
import type { Day } from "@body-os/domain/telemetry/day";
import type { DateTime } from "effect";
import { Context, Effect, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { NutritionUnavailableError } from "./nutrition-client.errors.ts";

export type NutritionClientError = NutritionUnavailableError | UnauthorizedError;

export type FoodEntryUpdate = { readonly id: FoodEntryId } & FoodEntryChanges;

export type MealTime = {
  readonly day: Day;
  readonly meal: Meal;
  readonly eatenAt: DateTime.Zoned;
};

export type FavouriteChange = {
  readonly food: FoodReference;
  readonly favourite: boolean;
};

export type NutritionGoalChange = { readonly day: Day } & NewNutritionGoal;

export type NewServing = {
  readonly product: ProductReference;
  readonly name: ServingName;
  readonly amount: number;
};

export type PersonalProductUpdate = { readonly id: PersonalProductId } & PersonalProductDetails;

export type RecipeUpdate = { readonly id: RecipeId } & RecipeDetails;

export type MealRecipe = {
  readonly day: Day;
  readonly meal: Meal;
  readonly name: RecipeDetails["name"];
  readonly cookedWeight?: number;
  readonly servingCount?: number;
};

type IngredientNotFoundError =
  | ProductNotFoundError
  | PersonalProductNotFoundError
  | RecipeNotFoundError;

export interface NutritionClientApi {
  readonly getFoodDay: (day: Day) => Effect.Effect<FoodDay, NutritionClientError>;
  readonly updateFoodEntry: (
    update: FoodEntryUpdate,
  ) => Effect.Effect<FoodEntry, FoodEntryNotFoundError | FoodDayClosedError | NutritionClientError>;
  readonly deleteFoodEntry: (
    id: FoodEntryId,
  ) => Effect.Effect<void, FoodDayClosedError | NutritionClientError>;
  readonly setMealTime: (
    time: MealTime,
  ) => Effect.Effect<
    ReadonlyArray<FoodEntry>,
    MealNotFoundError | EatenAtOutsideDayError | FoodDayClosedError | NutritionClientError
  >;
  readonly closeFoodDay: (
    day: Day,
  ) => Effect.Effect<DayClosure, FoodDayEmptyError | NutritionClientError>;
  readonly reopenFoodDay: (day: Day) => Effect.Effect<void, NutritionClientError>;
  readonly setNutritionGoal: (
    change: NutritionGoalChange,
  ) => Effect.Effect<NutritionGoal, NutritionClientError>;
  readonly findProductByBarcode: (
    barcode: CatalogCode,
  ) => Effect.Effect<Product, ProductNotFoundError | NutritionClientError>;
  readonly searchProducts: (query: SearchQuery) => Effect.Effect<FoodSearch, NutritionClientError>;
  readonly listRecentFoods: Effect.Effect<ReadonlyArray<RecentFood>, NutritionClientError>;
  readonly listRecipes: Effect.Effect<ReadonlyArray<Recipe>, NutritionClientError>;
  readonly logFood: (
    entries: readonly [NewFoodEntry, ...Array<NewFoodEntry>],
  ) => Effect.Effect<
    ReadonlyArray<FoodEntry>,
    | FoodDayClosedError
    | ProductNotFoundError
    | PersonalProductNotFoundError
    | RecipeNotFoundError
    | NutritionClientError
  >;
  readonly addServing: (
    serving: NewServing,
  ) => Effect.Effect<
    Product,
    ProductNotFoundError | PersonalProductNotFoundError | NutritionClientError
  >;
  readonly createPersonalProduct: (
    product: NewPersonalProduct,
  ) => Effect.Effect<
    PersonalProduct,
    NutritionValuesInconsistentError | BarcodeTakenError | NutritionClientError
  >;
  readonly updatePersonalProduct: (
    update: PersonalProductUpdate,
  ) => Effect.Effect<
    PersonalProduct,
    | PersonalProductNotFoundError
    | NutritionValuesInconsistentError
    | BarcodeTakenError
    | NutritionClientError
  >;
  readonly deletePersonalProduct: (
    id: PersonalProductId,
  ) => Effect.Effect<void, PersonalProductNotFoundError | NutritionClientError>;

  readonly createRecipe: (
    details: RecipeDetails,
  ) => Effect.Effect<
    Recipe,
    CookedWeightTooLowError | IngredientNotFoundError | NutritionClientError
  >;
  readonly updateRecipe: (
    update: RecipeUpdate,
  ) => Effect.Effect<
    Recipe,
    CookedWeightTooLowError | IngredientNotFoundError | NutritionClientError
  >;
  readonly deleteRecipe: (
    id: RecipeId,
  ) => Effect.Effect<void, RecipeNotFoundError | NutritionClientError>;
  readonly createRecipeFromMeal: (
    meal: MealRecipe,
  ) => Effect.Effect<Recipe, MealNotFoundError | CookedWeightTooLowError | NutritionClientError>;
  readonly listFavourites: Effect.Effect<ReadonlyArray<Food>, NutritionClientError>;
  readonly setFavourite: (
    change: FavouriteChange,
  ) => Effect.Effect<
    void,
    ProductNotFoundError | PersonalProductNotFoundError | RecipeNotFoundError | NutritionClientError
  >;
}

export class NutritionClient extends Context.Service<NutritionClient, NutritionClientApi>()(
  "body-os/client-runtime/nutrition/NutritionClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new NutritionUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const NutritionHttpClientLayer = Layer.effect(
  NutritionClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });
    const nutrition = client.nutrition;

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const getFoodDay = Effect.fn("NutritionClient.getFoodDay")(function* (day: Day) {
      return yield* nutrition["body_os.get_food_day"]({ params: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const updateFoodEntry = Effect.fn("NutritionClient.updateFoodEntry")(function* ({
      id,
      ...changes
    }: FoodEntryUpdate) {
      return yield* nutrition["body_os.update_food_entry"]({
        params: { id },
        payload: changes,
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const deleteFoodEntry = Effect.fn("NutritionClient.deleteFoodEntry")(function* (
      id: FoodEntryId,
    ) {
      return yield* nutrition["body_os.delete_food_entry"]({ params: { id } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const setMealTime = Effect.fn("NutritionClient.setMealTime")(function* ({
      day,
      meal,
      eatenAt,
    }: MealTime) {
      const { entries } = yield* nutrition["body_os.set_meal_time"]({
        params: { day, meal },
        payload: { eatenAt },
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return entries;
    });

    const closeFoodDay = Effect.fn("NutritionClient.closeFoodDay")(function* (day: Day) {
      return yield* nutrition["body_os.close_food_day"]({ params: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const reopenFoodDay = Effect.fn("NutritionClient.reopenFoodDay")(function* (day: Day) {
      return yield* nutrition["body_os.reopen_food_day"]({ params: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const setNutritionGoal = Effect.fn("NutritionClient.setNutritionGoal")(function* (
      change: NutritionGoalChange,
    ) {
      return yield* nutrition["body_os.set_nutrition_goal"]({ payload: change }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const findProductByBarcode = Effect.fn("NutritionClient.findProductByBarcode")(function* (
      barcode: CatalogCode,
    ) {
      const { product } = yield* nutrition["body_os.find_product_by_barcode"]({
        params: { barcode },
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return product;
    });

    const searchProducts = Effect.fn("NutritionClient.searchProducts")(function* (
      query: SearchQuery,
    ) {
      return yield* nutrition["body_os.search_products"]({ query: { query } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const listRecentFoods = nutrition["body_os.list_recent_foods"]({ query: {} }).pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.map(({ foods }) => foods),
      Effect.withSpan("NutritionClient.listRecentFoods"),
    );

    const listRecipes = nutrition["body_os.list_recipes"]().pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.map(({ recipes }) => recipes),
      Effect.withSpan("NutritionClient.listRecipes"),
    );

    const logFood = Effect.fn("NutritionClient.logFood")(function* (
      entries: readonly [NewFoodEntry, ...Array<NewFoodEntry>],
    ) {
      const logged = yield* nutrition["body_os.log_food"]({ payload: { entries } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );

      return logged.entries;
    });

    const addServing = Effect.fn("NutritionClient.addServing")(function* (serving: NewServing) {
      const { product } = yield* nutrition["body_os.add_serving"]({ payload: serving }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );

      return product;
    });

    const createPersonalProduct = Effect.fn("NutritionClient.createPersonalProduct")(function* (
      product: NewPersonalProduct,
    ) {
      return yield* nutrition["body_os.create_personal_product"]({ payload: product }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const createRecipe = Effect.fn("NutritionClient.createRecipe")(function* (
      details: RecipeDetails,
    ) {
      return yield* nutrition["body_os.create_recipe"]({ payload: details }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const updatePersonalProduct = Effect.fn("NutritionClient.updatePersonalProduct")(function* ({
      id,
      ...details
    }: PersonalProductUpdate) {
      return yield* nutrition["body_os.update_personal_product"]({
        params: { id },
        payload: details,
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const deletePersonalProduct = Effect.fn("NutritionClient.deletePersonalProduct")(function* (
      id: PersonalProductId,
    ) {
      return yield* nutrition["body_os.delete_personal_product"]({ params: { id } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const updateRecipe = Effect.fn("NutritionClient.updateRecipe")(function* ({
      id,
      ...details
    }: RecipeUpdate) {
      return yield* nutrition["body_os.update_recipe"]({ params: { id }, payload: details }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const deleteRecipe = Effect.fn("NutritionClient.deleteRecipe")(function* (id: RecipeId) {
      return yield* nutrition["body_os.delete_recipe"]({ params: { id } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const createRecipeFromMeal = Effect.fn("NutritionClient.createRecipeFromMeal")(function* (
      meal: MealRecipe,
    ) {
      return yield* nutrition["body_os.create_recipe_from_meal"]({ payload: meal }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const listFavourites = nutrition["body_os.list_favourites"]().pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.map(({ favourites }) => favourites),
      Effect.withSpan("NutritionClient.listFavourites"),
    );

    const setFavourite = Effect.fn("NutritionClient.setFavourite")(function* (
      change: FavouriteChange,
    ) {
      return yield* nutrition["body_os.set_favourite"]({ payload: change }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    return NutritionClient.of({
      getFoodDay,
      updateFoodEntry,
      deleteFoodEntry,
      setMealTime,
      closeFoodDay,
      reopenFoodDay,
      setNutritionGoal,
      findProductByBarcode,
      searchProducts,
      listRecentFoods,
      listRecipes,
      logFood,
      addServing,
      createPersonalProduct,
      createRecipe,
      createRecipeFromMeal,
      deletePersonalProduct,
      deleteRecipe,
      updatePersonalProduct,
      updateRecipe,
      listFavourites,
      setFavourite,
    });
  }),
);
