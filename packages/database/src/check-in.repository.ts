import { CheckInStorageError, CheckInStore } from "@body-os/core/context";
import { CheckIn, Energy, Note, Soreness, Tag } from "@body-os/domain/context/check-in";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const CheckInRow = Schema.Struct({
  day: Day,
  tags: Schema.Array(Tag),
  energy: Schema.NullOr(Energy),
  soreness: Schema.NullOr(Soreness),
  note: Schema.NullOr(Note),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const SaveCheckIn = Schema.Struct({
  userId: UserId,
  day: Day,
  tags: Schema.Array(Tag),
  energy: Schema.NullOr(Energy),
  soreness: Schema.NullOr(Soreness),
  note: Schema.NullOr(Note),
  loggedAt: Schema.DateTimeUtcFromDate,
});

const UserDay = Schema.Struct({ userId: UserId, day: Day });

const UserDays = Schema.Struct({ userId: UserId, from: Day, to: Day });

const TagRow = Schema.Struct({ tag: Tag });

const toCheckIn = (row: typeof CheckInRow.Type) => new CheckIn(row);

const storageError = (operation: string) => (cause: unknown) =>
  new CheckInStorageError({ operation, cause });

export const CheckInRepository = {
  layer: Layer.effect(
    CheckInStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const columns = sql.literal(
        `to_char("day", 'YYYY-MM-DD') as "day", "tags", "energy", "soreness", "note", "createdAt", "updatedAt"`,
      );

      const saveCheckIn = SqlSchema.findOne({
        Request: SaveCheckIn,
        Result: CheckInRow,
        execute: (record) => sql`
          insert into "checkIns"
            ("userId", "day", "tags", "energy", "soreness", "note", "createdAt", "updatedAt")
          values (
            ${record.userId}, ${record.day}, ${record.tags}::text[], ${record.energy},
            ${record.soreness}, ${record.note}, ${record.loggedAt}, ${record.loggedAt}
          )
          on conflict ("userId", "day") do update set
            "tags" = excluded."tags",
            "energy" = excluded."energy",
            "soreness" = excluded."soreness",
            "note" = excluded."note",
            "updatedAt" = excluded."updatedAt"
          returning ${columns}
        `,
      });

      const findCheckIn = SqlSchema.findOneOption({
        Request: UserDay,
        Result: CheckInRow,
        execute: ({ userId, day }) => sql`
          select ${columns} from "checkIns"
          where "userId" = ${userId} and "day" = ${day}
        `,
      });

      const findCheckIns = SqlSchema.findAll({
        Request: UserDays,
        Result: CheckInRow,
        execute: ({ userId, from, to }) => sql`
          select ${columns} from "checkIns"
          where "userId" = ${userId} and "day" between ${from} and ${to}
          order by "day"
        `,
      });

      const findTags = SqlSchema.findAll({
        Request: UserId,
        Result: TagRow,
        execute: (userId) => sql`
          select distinct unnest("tags") as "tag" from "checkIns"
          where "userId" = ${userId}
        `,
      });

      return CheckInStore.of({
        save: (record) =>
          saveCheckIn(record).pipe(Effect.map(toCheckIn), Effect.mapError(storageError("save"))),
        findByDay: (userId, day) =>
          findCheckIn({ userId, day }).pipe(
            Effect.map(Option.map(toCheckIn)),
            Effect.mapError(storageError("findByDay")),
          ),
        listBetween: (userId, from, to) =>
          findCheckIns({ userId, from, to }).pipe(
            Effect.map((rows) => rows.map(toCheckIn)),
            Effect.mapError(storageError("listBetween")),
          ),
        listLoggedTags: (userId) =>
          findTags(userId).pipe(
            Effect.map((rows) => rows.map((row) => row.tag)),
            Effect.mapError(storageError("listLoggedTags")),
          ),
      });
    }),
  ),
};
