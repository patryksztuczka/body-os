import type { UserId } from "@body-os/domain/identity/user";
import type { DayClosure } from "@body-os/domain/nutrition/food-day";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect } from "effect";

import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface DayClosureStoreApi {
  readonly close: (
    userId: UserId,
    day: Day,
    closedAt: DateTime.Utc,
  ) => Effect.Effect<DayClosure, NutritionStorageError>;
  readonly reopen: (userId: UserId, day: Day) => Effect.Effect<void, NutritionStorageError>;
  readonly listBetween: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<DayClosure>, NutritionStorageError>;
}

export class DayClosureStore extends Context.Service<DayClosureStore, DayClosureStoreApi>()(
  "body-os/core/nutrition/DayClosureStore",
) {}
