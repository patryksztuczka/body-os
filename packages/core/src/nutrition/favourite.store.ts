import type { UserId } from "@body-os/domain/identity/user";
import type { ProductReference } from "@body-os/domain/nutrition/product";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface FavouriteStoreApi {
  readonly add: (
    userId: UserId,
    food: ProductReference,
    starredAt: DateTime.Utc,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly remove: (
    userId: UserId,
    food: ProductReference,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly list: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<ProductReference>, NutritionStorageError>;
}

export class FavouriteStore extends Context.Service<FavouriteStore, FavouriteStoreApi>()(
  "body-os/core/nutrition/FavouriteStore",
) {}
