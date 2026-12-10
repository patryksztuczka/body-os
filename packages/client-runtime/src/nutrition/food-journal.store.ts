import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import type { Food } from "@body-os/domain/nutrition/food";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import type { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Product } from "@body-os/domain/nutrition/product";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import type { Recipe } from "@body-os/domain/nutrition/recipe";
import type { Day } from "@body-os/domain/telemetry/day";
import type { DateTime, Effect, Option } from "effect";
import { Context } from "effect";

import type { Amendment, QueuedWrite, RejectedWrite } from "./food-journal-write.ts";
import type { FoodJournalStorageError } from "./food-journal.errors.ts";

export interface SavedFoodDay {
  readonly entries: ReadonlyArray<FoodEntry>;
  readonly goal: NutritionGoal | null;
  readonly closedAt: DateTime.Utc | null;
  readonly savedAt: DateTime.Utc | null;
}

export interface DayClosureChange {
  readonly day: Day;
  readonly closedAt: DateTime.Utc | null;
}

export interface CachePatch {
  readonly upsert: ReadonlyArray<FoodEntry>;
  readonly remove: ReadonlyArray<FoodEntryId>;
  readonly closures: ReadonlyArray<DayClosureChange>;
}

export interface SavedList<A> {
  readonly items: ReadonlyArray<A>;
  readonly savedAt: DateTime.Utc;
}

type Stored<A> = Effect.Effect<A, FoodJournalStorageError>;

export interface FoodJournalStoreApi {
  readonly saveFoodDay: (foodDay: FoodDay, savedAt: DateTime.Utc) => Stored<void>;
  readonly foodDay: (day: Day) => Stored<SavedFoodDay>;
  readonly goals: Stored<ReadonlyArray<NutritionGoal>>;
  readonly saveGoal: (goal: NutritionGoal) => Stored<void>;
  readonly entry: (id: FoodEntryId) => Stored<Option.Option<FoodEntry>>;
  readonly patch: (patch: CachePatch) => Stored<void>;
  readonly saveFoods: (foods: ReadonlyArray<Food>) => Stored<void>;
  readonly removeFood: (food: FoodReference) => Stored<void>;
  readonly food: (food: FoodReference) => Stored<Option.Option<Food>>;
  readonly ownProduct: (barcode: CatalogCode) => Stored<Option.Option<Product>>;
  readonly searchOwnFoods: (words: ReadonlyArray<string>) => Stored<ReadonlyArray<Food>>;
  readonly saveRecentFoods: (
    foods: ReadonlyArray<RecentFood>,
    savedAt: DateTime.Utc,
  ) => Stored<void>;
  readonly recentFoods: Stored<Option.Option<SavedList<RecentFood>>>;
  readonly saveFavourites: (foods: ReadonlyArray<Food>, savedAt: DateTime.Utc) => Stored<void>;
  readonly favourites: Stored<Option.Option<SavedList<Food>>>;
  readonly saveRecipes: (recipes: ReadonlyArray<Recipe>, savedAt: DateTime.Utc) => Stored<void>;
  readonly recipes: Stored<Option.Option<SavedList<Recipe>>>;
  readonly pending: Stored<ReadonlyArray<QueuedWrite>>;
  readonly rejected: Stored<ReadonlyArray<RejectedWrite>>;
  readonly amend: (amendment: Amendment) => Stored<void>;
  readonly settle: (seq: number, patch: CachePatch) => Stored<void>;
  readonly reject: (seq: number, reason: string) => Stored<void>;
  readonly dismissRejected: Stored<void>;
}

export class FoodJournalStore extends Context.Service<FoodJournalStore, FoodJournalStoreApi>()(
  "body-os/client-runtime/nutrition/FoodJournalStore",
) {}
