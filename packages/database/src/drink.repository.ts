import { DrinkStorageError, DrinkStore } from "@body-os/core/context";
import {
  Drink,
  DrinkId,
  DrinkKind,
  GlassMl,
  WaterGlasses,
  WaterGoal,
} from "@body-os/domain/context/drink";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const MILLISECONDS_PER_MINUTE = 60_000;

const DrinkRow = Schema.Struct({
  id: DrinkId,
  kind: DrinkKind,
  day: Day,
  drunkAt: Schema.DateTimeUtcFromDate,
  drunkAtOffsetMinutes: Schema.Int,
});

const InsertDrink = Schema.Struct({
  ...DrinkRow.fields,
  userId: UserId,
  loggedAt: Schema.DateTimeUtcFromDate,
});

const UserDrink = Schema.Struct({ userId: UserId, id: DrinkId });

const UserDay = Schema.Struct({ userId: UserId, day: Day });

const WaterGoalRow = Schema.Struct({ glasses: WaterGlasses, glassMl: GlassMl });

const SaveWaterGoal = Schema.Struct({
  ...WaterGoalRow.fields,
  userId: UserId,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const toDrink = (row: typeof DrinkRow.Type) =>
  new Drink({
    id: row.id,
    kind: row.kind,
    day: row.day,
    drunkAt: DateTime.makeZonedUnsafe(row.drunkAt, {
      timeZone: DateTime.zoneMakeOffset(row.drunkAtOffsetMinutes * MILLISECONDS_PER_MINUTE),
    }),
  });

const toWaterGoal = (row: typeof WaterGoalRow.Type) => new WaterGoal(row);

const storageError = (operation: string) => (cause: unknown) =>
  new DrinkStorageError({ operation, cause });

export const DrinkRepository = {
  layer: Layer.effect(
    DrinkStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const columns = sql.literal(
        `"id"::text as "id", "kind", to_char("day", 'YYYY-MM-DD') as "day", "drunkAt", "drunkAtOffsetMinutes"`,
      );

      const insertDrink = SqlSchema.void({
        Request: InsertDrink,
        execute: (drink) => sql`
          insert into "drinks"
            ("userId", "id", "kind", "day", "drunkAt", "drunkAtOffsetMinutes", "loggedAt")
          values (
            ${drink.userId}, ${drink.id}::uuid, ${drink.kind}, ${drink.day}, ${drink.drunkAt},
            ${drink.drunkAtOffsetMinutes}, ${drink.loggedAt}
          )
          on conflict ("userId", "id") do nothing
        `,
      });

      const findDrink = SqlSchema.findOne({
        Request: UserDrink,
        Result: DrinkRow,
        execute: ({ userId, id }) => sql`
          select ${columns} from "drinks"
          where "userId" = ${userId} and "id" = ${id}::uuid
        `,
      });

      const deleteDrink = SqlSchema.void({
        Request: UserDrink,
        execute: ({ userId, id }) => sql`
          delete from "drinks" where "userId" = ${userId} and "id" = ${id}::uuid
        `,
      });

      const findDrinks = SqlSchema.findAll({
        Request: UserDay,
        Result: DrinkRow,
        execute: ({ userId, day }) => sql`
          select ${columns} from "drinks"
          where "userId" = ${userId} and "day" = ${day}
          order by "drunkAt", "loggedAt", "id"
        `,
      });

      const findWaterGoal = SqlSchema.findOneOption({
        Request: UserId,
        Result: WaterGoalRow,
        execute: (userId) => sql`
          select "glasses", "glassMl" from "waterGoals" where "userId" = ${userId}
        `,
      });

      const saveWaterGoal = SqlSchema.findOne({
        Request: SaveWaterGoal,
        Result: WaterGoalRow,
        execute: (goal) => sql`
          insert into "waterGoals" ("userId", "glasses", "glassMl", "updatedAt")
          values (${goal.userId}, ${goal.glasses}, ${goal.glassMl}, ${goal.updatedAt})
          on conflict ("userId") do update set
            "glasses" = excluded."glasses",
            "glassMl" = excluded."glassMl",
            "updatedAt" = excluded."updatedAt"
          returning "glasses", "glassMl"
        `,
      });

      return DrinkStore.of({
        insert: (userId, drink, loggedAt) =>
          insertDrink({
            userId,
            id: drink.id,
            kind: drink.kind,
            day: drink.day,
            drunkAt: DateTime.toUtc(drink.drunkAt),
            drunkAtOffsetMinutes: Math.round(
              DateTime.zonedOffset(drink.drunkAt) / MILLISECONDS_PER_MINUTE,
            ),
            loggedAt,
          }).pipe(
            Effect.andThen(findDrink({ userId, id: drink.id })),
            Effect.map(toDrink),
            sql.withTransaction,
            Effect.mapError(storageError("insert")),
          ),
        remove: (userId, id) =>
          deleteDrink({ userId, id }).pipe(Effect.mapError(storageError("remove"))),
        listOfDay: (userId, day) =>
          findDrinks({ userId, day }).pipe(
            Effect.map((rows) => rows.map(toDrink)),
            Effect.mapError(storageError("listOfDay")),
          ),
        findWaterGoal: (userId) =>
          findWaterGoal(userId).pipe(
            Effect.map(Option.map(toWaterGoal)),
            Effect.mapError(storageError("findWaterGoal")),
          ),
        saveWaterGoal: (userId, goal, updatedAt) =>
          saveWaterGoal({ userId, ...goal, updatedAt }).pipe(
            Effect.map(toWaterGoal),
            Effect.mapError(storageError("saveWaterGoal")),
          ),
      });
    }),
  ),
};
