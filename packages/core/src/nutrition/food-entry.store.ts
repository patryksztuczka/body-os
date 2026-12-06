import type { UserId } from "@body-os/domain/identity/user";
import type { FoodEntry, FoodEntryId, LoggedServing } from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { Array as Arr, DateTime, Effect } from "effect";

import type { WordMatching } from "./catalog.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface EatenFood {
  readonly food: FoodReference;
  readonly amount: number;
  readonly serving: LoggedServing | null;
  readonly eatenAt: DateTime.Zoned;
}

export interface EatenFoodMatches {
  readonly count: number;
  readonly foods: ReadonlyArray<EatenFood>;
}

export interface FoodEntryStoreApi {
  readonly findByIds: (
    userId: UserId,
    ids: ReadonlyArray<FoodEntryId>,
  ) => Effect.Effect<ReadonlyArray<FoodEntry>, NutritionStorageError>;
  readonly insert: (
    userId: UserId,
    entries: ReadonlyArray<FoodEntry>,
    loggedAt: DateTime.Utc,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly update: (
    userId: UserId,
    entries: ReadonlyArray<FoodEntry>,
    updatedAt: DateTime.Utc,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly remove: (userId: UserId, id: FoodEntryId) => Effect.Effect<void, NutritionStorageError>;
  readonly listBetween: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<FoodEntry>, NutritionStorageError>;
  readonly listEatenSince: (
    userId: UserId,
    since: DateTime.Utc,
    limit: number,
  ) => Effect.Effect<ReadonlyArray<EatenFood>, NutritionStorageError>;
  readonly searchEaten: (
    userId: UserId,
    words: Arr.NonEmptyReadonlyArray<string>,
    matching: WordMatching,
    limit: number,
  ) => Effect.Effect<EatenFoodMatches, NutritionStorageError>;
}

export class FoodEntryStore extends Context.Service<FoodEntryStore, FoodEntryStoreApi>()(
  "body-os/core/nutrition/FoodEntryStore",
) {}
