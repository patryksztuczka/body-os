import { NutritionGoalStore, NutritionStorageError } from "@body-os/core/nutrition";
import { UserId } from "@body-os/domain/identity/user";
import {
  GoalCalories,
  Pace,
  ProteinPerKilogram,
  ReferenceWeight,
} from "@body-os/domain/nutrition/nutrition-goal";
import { Day } from "@body-os/domain/telemetry/day";
import { Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const NutritionGoalRow = Schema.Struct({
  calories: GoalCalories,
  proteinPerKilogram: ProteinPerKilogram,
  referenceWeight: ReferenceWeight,
  pace: Schema.NullOr(Pace),
  appliesFrom: Day,
  setAt: Schema.DateTimeUtcFromDate,
});

const SaveGoal = Schema.Struct({ userId: UserId, ...NutritionGoalRow.fields });

const UserDay = Schema.Struct({ userId: UserId, day: Day });

const storageError = (operation: string) => (cause: unknown) =>
  new NutritionStorageError({ operation, cause });

export const NutritionGoalRepository = {
  layer: Layer.effect(
    NutritionGoalStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const removeQueuedAfter = SqlSchema.void({
        Request: UserDay,
        execute: ({ userId, day }) => sql`
          delete from "nutritionGoals"
          where "userId" = ${userId} and "appliesFrom" > ${day}
        `,
      });

      const saveGoal = SqlSchema.void({
        Request: SaveGoal,
        execute: (goal) => sql`
          insert into "nutritionGoals"
            ("userId", "appliesFrom", "calories", "proteinPerKilogram", "referenceWeight", "pace", "setAt")
          values (
            ${goal.userId}, ${goal.appliesFrom}, ${goal.calories}, ${goal.proteinPerKilogram},
            ${goal.referenceWeight}, ${goal.pace}, ${goal.setAt}
          )
          on conflict ("userId", "appliesFrom") do update set
            "calories" = excluded."calories",
            "proteinPerKilogram" = excluded."proteinPerKilogram",
            "referenceWeight" = excluded."referenceWeight",
            "pace" = excluded."pace",
            "setAt" = excluded."setAt"
        `,
      });

      const findGoals = SqlSchema.findAll({
        Request: UserDay,
        Result: NutritionGoalRow,
        execute: ({ userId, day }) => sql`
          select "calories", "proteinPerKilogram", "referenceWeight", "pace",
            to_char("appliesFrom", 'YYYY-MM-DD') as "appliesFrom", "setAt"
          from "nutritionGoals"
          where "userId" = ${userId} and "appliesFrom" <= ${day}
          order by "appliesFrom"
        `,
      });

      return NutritionGoalStore.of({
        save: (userId, goal) =>
          removeQueuedAfter({ userId, day: goal.appliesFrom }).pipe(
            Effect.andThen(saveGoal({ userId, ...goal })),
            sql.withTransaction,
            Effect.mapError(storageError("save")),
          ),
        listUpTo: (userId, day) =>
          findGoals({ userId, day }).pipe(Effect.mapError(storageError("listUpTo"))),
      });
    }),
  ),
};
