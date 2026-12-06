import type { UserId } from "@body-os/domain/identity/user";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface FavouriteStoreApi {
  readonly add: (
    userId: UserId,
    food: FoodReference,
    starredAt: DateTime.Utc,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly remove: (
    userId: UserId,
    food: FoodReference,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly list: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<FoodReference>, NutritionStorageError>;
}

export class FavouriteStore extends Context.Service<FavouriteStore, FavouriteStoreApi>()(
  "body-os/core/nutrition/FavouriteStore",
) {}
