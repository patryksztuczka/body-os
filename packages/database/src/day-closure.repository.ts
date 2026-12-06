import { DayClosureStore, NutritionStorageError } from "@body-os/core/nutrition";
import { UserId } from "@body-os/domain/identity/user";
import { DayClosure } from "@body-os/domain/nutrition/food-day";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const DayClosureRow = Schema.Struct({ day: Day, closedAt: Schema.DateTimeUtcFromDate });

const CloseDay = Schema.Struct({
  userId: UserId,
  day: Day,
  closedAt: Schema.DateTimeUtcFromDate,
});

const UserDay = Schema.Struct({ userId: UserId, day: Day });

const UserDays = Schema.Struct({ userId: UserId, from: Day, to: Day });

const toDayClosure = (row: typeof DayClosureRow.Type) => new DayClosure(row);

const storageError = (operation: string) => (cause: unknown) =>
  new NutritionStorageError({ operation, cause });

export const DayClosureRepository = {
  layer: Layer.effect(
    DayClosureStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const columns = sql.literal(`to_char("day", 'YYYY-MM-DD') as "day", "closedAt"`);

      const closeDay = SqlSchema.findOne({
        Request: CloseDay,
        Result: DayClosureRow,
        execute: ({ userId, day, closedAt }) => sql`
          with "inserted" as (
            insert into "dayClosures" ("userId", "day", "closedAt")
            values (${userId}, ${day}, ${closedAt})
            on conflict ("userId", "day") do nothing
            returning ${columns}
          )
          select * from "inserted"
          union all
          select ${columns} from "dayClosures"
          where "userId" = ${userId} and "day" = ${day}
            and not exists (select 1 from "inserted")
        `,
      });

      const reopenDay = SqlSchema.void({
        Request: UserDay,
        execute: ({ userId, day }) => sql`
          delete from "dayClosures" where "userId" = ${userId} and "day" = ${day}
        `,
      });

      const findClosures = SqlSchema.findAll({
        Request: UserDays,
        Result: DayClosureRow,
        execute: ({ userId, from, to }) => sql`
          select ${columns} from "dayClosures"
          where "userId" = ${userId} and "day" between ${from} and ${to}
          order by "day"
        `,
      });

      return DayClosureStore.of({
        close: (userId, day, closedAt) =>
          closeDay({ userId, day, closedAt: DateTime.toUtc(closedAt) }).pipe(
            Effect.map(toDayClosure),
            Effect.mapError(storageError("close")),
          ),
        reopen: (userId, day) =>
          reopenDay({ userId, day }).pipe(Effect.mapError(storageError("reopen"))),
        listBetween: (userId, from, to) =>
          findClosures({ userId, from, to }).pipe(
            Effect.map((rows) => rows.map(toDayClosure)),
            Effect.mapError(storageError("listBetween")),
          ),
      });
    }),
  ),
};
