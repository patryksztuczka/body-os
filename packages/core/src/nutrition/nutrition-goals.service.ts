import type { UserId } from "@body-os/domain/identity/user";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { NewNutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer } from "effect";

import { addDays, dayOf } from "../telemetry/index.ts";
import { NutritionGoalStore } from "./nutrition-goal.store.ts";
import type { NutritionGoalRecord } from "./nutrition-goal.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface NutritionGoalsServiceApi {
  readonly set: (
    userId: UserId,
    goal: NewNutritionGoal,
    today?: Day,
  ) => Effect.Effect<NutritionGoal, NutritionStorageError>;
  readonly listUpTo: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<NutritionGoal>, NutritionStorageError>;
}

const nutritionGoalOf = (record: NutritionGoalRecord) =>
  new NutritionGoal({ ...record, targets: derivedTargets(record) });

export class NutritionGoalsService extends Context.Service<
  NutritionGoalsService,
  NutritionGoalsServiceApi
>()("body-os/core/nutrition/NutritionGoalsService", {
  make: Effect.gen(function* () {
    const store = yield* NutritionGoalStore;

    const resolveAppliesFrom = (
      userId: UserId,
      effective: NewNutritionGoal["effective"],
      day: Day,
    ) => {
      const tomorrow = addDays(day, 1);

      if (effective === "today") return Effect.succeed(day);

      if (effective === "tomorrow") return Effect.succeed(tomorrow);

      return Effect.map(store.listUpTo(userId, tomorrow), (earlier) =>
        earlier.some(({ appliesFrom }) => appliesFrom < day) ? tomorrow : day,
      );
    };

    const set = Effect.fn("NutritionGoalsService.set")(function* (
      userId: UserId,
      goal: NewNutritionGoal,
      today?: Day,
    ) {
      const setAt = yield* DateTime.now;
      const day = today ?? dayOf(setAt);
      const appliesFrom = yield* resolveAppliesFrom(userId, goal.effective, day);

      const record: NutritionGoalRecord = {
        calories: goal.calories,
        proteinPerKilogram: goal.proteinPerKilogram,
        referenceWeight: goal.referenceWeight,
        pace: goal.pace ?? null,
        appliesFrom,
        setAt,
      };

      yield* store.save(userId, record);

      return nutritionGoalOf(record);
    });

    const listUpTo = Effect.fn("NutritionGoalsService.listUpTo")(function* (
      userId: UserId,
      day: Day,
    ) {
      return (yield* store.listUpTo(userId, day)).map(nutritionGoalOf);
    });

    return { set, listUpTo };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
