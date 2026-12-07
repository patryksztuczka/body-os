import { Api } from "@body-os/domain/api";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { Food } from "@body-os/domain/nutrition/food";
import type { DayClosure, FoodDay } from "@body-os/domain/nutrition/food-day";
import type {
  FoodEntry,
  FoodEntryChanges,
  FoodEntryId,
} from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { NewNutritionGoal, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type {
  EatenAtOutsideDayError,
  FoodDayClosedError,
  FoodDayEmptyError,
  FoodEntryNotFoundError,
  MealNotFoundError,
  PersonalProductNotFoundError,
  ProductNotFoundError,
  RecipeNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type { Product } from "@body-os/domain/nutrition/product";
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
    barcode: Barcode,
  ) => Effect.Effect<Product, ProductNotFoundError | NutritionClientError>;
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
      barcode: Barcode,
    ) {
      const { product } = yield* nutrition["body_os.find_product_by_barcode"]({
        params: { barcode },
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return product;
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
      listFavourites,
      setFavourite,
    });
  }),
);
