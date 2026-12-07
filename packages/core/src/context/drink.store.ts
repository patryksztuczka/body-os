import type {
  Drink,
  DrinkId,
  GlassMl,
  WaterGlasses,
  WaterGoal,
} from "@body-os/domain/context/drink";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { DrinkStorageError } from "./drink.errors.ts";

export interface WaterGoalRecord {
  readonly glasses: WaterGlasses;
  readonly glassMl: GlassMl;
}

export interface DrinkStoreApi {
  readonly insert: (
    userId: UserId,
    drink: Drink,
    loggedAt: DateTime.Utc,
  ) => Effect.Effect<Drink, DrinkStorageError>;
  readonly remove: (userId: UserId, id: DrinkId) => Effect.Effect<void, DrinkStorageError>;
  readonly listOfDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<Drink>, DrinkStorageError>;
  readonly findWaterGoal: (
    userId: UserId,
  ) => Effect.Effect<Option.Option<WaterGoal>, DrinkStorageError>;
  readonly saveWaterGoal: (
    userId: UserId,
    goal: WaterGoalRecord,
    updatedAt: DateTime.Utc,
  ) => Effect.Effect<WaterGoal, DrinkStorageError>;
}

export class DrinkStore extends Context.Service<DrinkStore, DrinkStoreApi>()(
  "body-os/core/context/DrinkStore",
) {}
