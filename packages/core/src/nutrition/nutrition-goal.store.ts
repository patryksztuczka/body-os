import type { UserId } from "@body-os/domain/identity/user";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface NutritionGoalRecord {
  readonly calories: number;
  readonly proteinPerKilogram: number;
  readonly referenceWeight: number;
  readonly pace: Pace | null;
  readonly appliesFrom: Day;
  readonly setAt: DateTime.Utc;
}

export interface NutritionGoalStoreApi {
  readonly save: (
    userId: UserId,
    goal: NutritionGoalRecord,
  ) => Effect.Effect<void, NutritionStorageError>;
  readonly listUpTo: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<NutritionGoalRecord>, NutritionStorageError>;
}

export class NutritionGoalStore extends Context.Service<
  NutritionGoalStore,
  NutritionGoalStoreApi
>()("body-os/core/nutrition/NutritionGoalStore") {}
