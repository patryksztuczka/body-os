import type { UserId } from "@body-os/domain/identity/user";
import type { ProductName } from "@body-os/domain/nutrition/catalog-product";
import type { RecipeId } from "@body-os/domain/nutrition/food-reference";
import type { Ingredient, Recipe } from "@body-os/domain/nutrition/recipe";
import { Context } from "effect";
import type { Array as Arr, DateTime, Effect, Option } from "effect";

import type { WordMatching } from "./catalog.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface RecipeRecord {
  readonly userId: UserId;
  readonly name: ProductName;
  readonly ingredients: ReadonlyArray<Ingredient>;
  readonly cookedWeight: number;
  readonly servingCount: number;
  readonly savedAt: DateTime.Utc;
}

export interface RecipeMatches {
  readonly count: number;
  readonly recipes: ReadonlyArray<Recipe>;
}

export interface RecipeStoreApi {
  readonly search: (
    userId: UserId,
    words: Arr.NonEmptyReadonlyArray<string>,
    matching: WordMatching,
    limit: number,
  ) => Effect.Effect<RecipeMatches, NutritionStorageError>;
  readonly findByIds: (
    userId: UserId,
    ids: ReadonlyArray<RecipeId>,
  ) => Effect.Effect<ReadonlyArray<Recipe>, NutritionStorageError>;
  readonly list: (userId: UserId) => Effect.Effect<ReadonlyArray<Recipe>, NutritionStorageError>;
  readonly insert: (record: RecipeRecord) => Effect.Effect<Recipe, NutritionStorageError>;
  readonly replace: (
    id: RecipeId,
    record: RecipeRecord,
  ) => Effect.Effect<Option.Option<Recipe>, NutritionStorageError>;
  readonly remove: (userId: UserId, id: RecipeId) => Effect.Effect<boolean, NutritionStorageError>;
}

export class RecipeStore extends Context.Service<RecipeStore, RecipeStoreApi>()(
  "body-os/core/nutrition/RecipeStore",
) {}
