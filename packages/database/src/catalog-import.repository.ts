import {
  CatalogDumpEmptyError,
  CatalogImportStore,
  CatalogStorageError,
} from "@body-os/core/nutrition";
import type { CatalogProductRecord } from "@body-os/core/nutrition";
import { DateTime, Deferred, Effect, Layer, Redacted, Schema, Stream } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import pg from "pg";
import { from as copyFrom } from "pg-copy-streams";
import type { CopyStreamQuery } from "pg-copy-streams";

import { DatabaseUrl } from "./database-url.ts";

const COPY_COLUMNS = [
  "barcode",
  "name",
  "brand",
  "nutritionBasis",
  "calories",
  "protein",
  "carbohydrates",
  "fat",
  "sugars",
  "saturatedFat",
  "fibre",
  "salt",
  "packageAmount",
  "servingAmount",
  "uniqueScans",
  "lastModifiedAt",
  "verified",
  "attribution",
  "sourceId",
  "aliases",
  "servings",
] as const;

const COMPARED_COLUMNS = COPY_COLUMNS.filter(
  (column) => column !== "barcode" && column !== "uniqueScans" && column !== "lastModifiedAt",
);

const NULL = "\\N";

const copyText = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replaceAll("\t", "\\t")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r");

const copyValue = (value: string | number | boolean | null) =>
  value === null ? NULL : copyText(String(value));

const servingsJsonOf = (record: CatalogProductRecord) =>
  JSON.stringify(record.servings.map(({ name, amount }) => ({ name, amount })));

const toCopyLine = (record: CatalogProductRecord): string =>
  `${[
    record.barcode,
    record.name,
    record.brand,
    record.nutritionBasis,
    record.nutritionValues.calories,
    record.nutritionValues.protein,
    record.nutritionValues.carbohydrates,
    record.nutritionValues.fat,
    record.nutritionValues.sugars,
    record.nutritionValues.saturatedFat,
    record.nutritionValues.fibre,
    record.nutritionValues.salt,
    record.packageAmount,
    record.servingAmount,
    record.uniqueScans,
    record.lastModifiedAt === null ? null : DateTime.formatIso(record.lastModifiedAt),
    record.verified,
    record.attribution,
    record.sourceId,
    record.aliases,
    servingsJsonOf(record),
  ]
    .map(copyValue)
    .join("\t")}\n`;

const toVerifiedJsonRow = (record: CatalogProductRecord) => ({
  barcode: record.barcode,
  name: record.name,
  brand: record.brand,
  nutritionBasis: record.nutritionBasis,
  calories: record.nutritionValues.calories,
  protein: record.nutritionValues.protein,
  carbohydrates: record.nutritionValues.carbohydrates,
  fat: record.nutritionValues.fat,
  sugars: record.nutritionValues.sugars,
  saturatedFat: record.nutritionValues.saturatedFat,
  fibre: record.nutritionValues.fibre,
  salt: record.nutritionValues.salt,
  packageAmount: record.packageAmount,
  servingAmount: record.servingAmount,
  uniqueScans: record.uniqueScans,
  lastModifiedAt: record.lastModifiedAt === null ? null : DateTime.formatIso(record.lastModifiedAt),
  attribution: record.attribution,
  sourceId: record.sourceId,
  aliases: record.aliases,
  servings: record.servings.map(({ name, amount }) => ({ name, amount })),
});

const quoted = (columns: ReadonlyArray<string>, table?: string) =>
  columns.map((column) => `${table === undefined ? "" : `${table}.`}"${column}"`).join(", ");

const ReplacementRow = Schema.Struct({
  loaded: Schema.Int,
  added: Schema.Int,
  changed: Schema.Int,
  removed: Schema.Int,
});

const storageError = (operation: string) => (cause: unknown) =>
  new CatalogStorageError({ operation, cause });

const settled = (writable: CopyStreamQuery, wait: (done: () => void) => void) =>
  Effect.callback<void>((resume) => {
    const done = () => resume(Effect.void);

    wait(done);

    return Effect.sync(() => {
      writable.off("drain", done);
    });
  });

const writeLines = <E, R>(writable: CopyStreamQuery, lines: Stream.Stream<string, E, R>) =>
  Effect.gen(function* () {
    const failed = yield* Deferred.make<never, CatalogStorageError>();

    writable.on("error", (cause) => {
      Deferred.doneUnsafe(failed, Effect.fail(storageError("copy")(cause)));
    });

    const orFailure = (effect: Effect.Effect<void>) =>
      Effect.raceFirst(effect, Deferred.await(failed));

    yield* lines.pipe(
      Stream.runForEachArray((chunk) =>
        orFailure(
          settled(writable, (done) => {
            if (writable.write(chunk.join(""))) {
              done();
            } else {
              writable.once("drain", done);
            }
          }),
        ),
      ),
    );

    yield* orFailure(settled(writable, (done) => writable.end(done)));
  }).pipe(Effect.onError(() => Effect.sync(() => writable.destroy())));

export const CatalogImportRepository = {
  layer: Layer.effect(
    CatalogImportStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { url } = yield* DatabaseUrl;

      const connect = Effect.acquireRelease(
        Effect.tryPromise({
          try: async () => {
            const client = new pg.Client({ connectionString: Redacted.value(url) });

            await client.connect();

            return client;
          },
          catch: storageError("connect"),
        }),
        (client) => Effect.promise(() => client.end()),
      );

      const copyInto = <E, R>(products: Stream.Stream<CatalogProductRecord, E, R>) =>
        Effect.scoped(
          Effect.gen(function* () {
            const client = yield* connect;

            const copy = client.query(
              copyFrom(`copy "nextCatalogProducts" (${quoted(COPY_COLUMNS)}) from stdin`),
            );

            yield* writeLines(copy, products.pipe(Stream.map(toCopyLine)));
          }),
        );

      const prepare = Effect.gen(function* () {
        yield* sql`drop table if exists "nextCatalogProducts"`;
        yield* sql`
          create table "nextCatalogProducts"
          (like "catalogProducts" including defaults including generated including constraints)
        `;
      }).pipe(Effect.mapError(storageError("prepare")));

      const index = Effect.gen(function* () {
        yield* sql`
          delete from "nextCatalogProducts" as "older"
          using "nextCatalogProducts" as "newer"
          where "older"."barcode" = "newer"."barcode" and "older".ctid < "newer".ctid
        `;
        yield* sql`
          alter table "nextCatalogProducts"
          add constraint "nextCatalogProducts_pkey" primary key ("barcode")
        `;
        yield* sql`
          create index "nextCatalogProducts_searchText_idx"
          on "nextCatalogProducts" using gin ("searchText" gin_trgm_ops)
        `;
        yield* sql`
          create index "nextCatalogProducts_verified_idx"
          on "nextCatalogProducts" ("barcode") where "verified"
        `;
        yield* sql`analyze "nextCatalogProducts"`;
      }).pipe(Effect.mapError(storageError("index")));

      const compareOff = SqlSchema.findOne({
        Request: Schema.Void,
        Result: ReplacementRow,
        execute: () => sql`
          select
            (count(*) filter (where "next"."barcode" is not null))::int as "loaded",
            (count(*) filter (where "current"."barcode" is null))::int as "added",
            (count(*) filter (
              where "next"."barcode" is not null and "current"."barcode" is not null
              and (${sql.literal(quoted(COMPARED_COLUMNS, '"next"'))})
                is distinct from (${sql.literal(quoted(COMPARED_COLUMNS, '"current"'))})
            ))::int as "changed",
            (count(*) filter (where "next"."barcode" is null))::int as "removed"
          from "nextCatalogProducts" as "next"
          full join (select * from "catalogProducts" where not "verified") as "current"
            on "current"."barcode" = "next"."barcode"
        `,
      });

      const compareVerified = SqlSchema.findOne({
        Request: Schema.Void,
        Result: ReplacementRow,
        execute: () => sql`
          select
            (count(*) filter (where "next"."barcode" is not null))::int as "loaded",
            (count(*) filter (where "current"."barcode" is null))::int as "added",
            (count(*) filter (
              where "next"."barcode" is not null and "current"."barcode" is not null
              and (${sql.literal(quoted(COMPARED_COLUMNS, '"next"'))})
                is distinct from (${sql.literal(quoted(COMPARED_COLUMNS, '"current"'))})
            ))::int as "changed",
            (count(*) filter (where "next"."barcode" is null))::int as "removed"
          from "incomingVerifiedCatalog" as "next"
          full join (select * from "catalogProducts" where "verified") as "current"
            on "current"."barcode" = "next"."barcode"
        `,
      });

      const swap = Effect.gen(function* () {
        yield* sql`lock table "catalogProducts" in access exclusive mode`;

        const replacement = yield* compareOff(undefined);

        if (replacement.loaded === 0) {
          return yield* new CatalogDumpEmptyError({});
        }

        const copyColumns = sql.literal(quoted(COPY_COLUMNS));

        yield* sql`
          insert into "nextCatalogProducts" (${copyColumns})
          select ${copyColumns} from "catalogProducts" where "verified"
        `;

        yield* sql`drop table "catalogProducts"`;
        yield* sql`alter table "nextCatalogProducts" rename to "catalogProducts"`;
        yield* sql`alter index "nextCatalogProducts_pkey" rename to "catalogProducts_pkey"`;
        yield* sql`
          alter index "nextCatalogProducts_searchText_idx"
          rename to "catalogProducts_searchText_idx"
        `;
        yield* sql`
          alter index "nextCatalogProducts_verified_idx"
          rename to "catalogProducts_verified_idx"
        `;

        return replacement;
      }).pipe(
        sql.withTransaction,
        Effect.catchTag(["SqlError", "SchemaError", "NoSuchElementError"], storageError("swap")),
      );

      const replaceVerified = (products: ReadonlyArray<CatalogProductRecord>) => {
        if (products.length === 0) {
          return Effect.fail(new CatalogDumpEmptyError({}));
        }

        const payload = JSON.stringify(products.map(toVerifiedJsonRow));
        const copyColumns = sql.literal(quoted(COPY_COLUMNS));

        return Effect.gen(function* () {
          yield* sql`lock table "catalogProducts" in access exclusive mode`;
          yield* sql`
            create temp table "incomingVerifiedCatalog"
            (like "catalogProducts" including defaults including generated including constraints)
            on commit drop
          `;
          yield* sql`
            insert into "incomingVerifiedCatalog" (${copyColumns})
            select
              r."barcode", r."name", r."brand", r."nutritionBasis",
              r."calories", r."protein", r."carbohydrates", r."fat",
              r."sugars", r."saturatedFat", r."fibre", r."salt",
              r."packageAmount", r."servingAmount", r."uniqueScans", r."lastModifiedAt",
              true, r."attribution", r."sourceId", r."aliases", r."servings"
            from jsonb_to_recordset(${payload}::jsonb) as r(
              "barcode" text,
              "name" text,
              "brand" text,
              "nutritionBasis" text,
              "calories" double precision,
              "protein" double precision,
              "carbohydrates" double precision,
              "fat" double precision,
              "sugars" double precision,
              "saturatedFat" double precision,
              "fibre" double precision,
              "salt" double precision,
              "packageAmount" double precision,
              "servingAmount" double precision,
              "uniqueScans" integer,
              "lastModifiedAt" timestamptz,
              "attribution" text,
              "sourceId" text,
              "aliases" text,
              "servings" jsonb
            )
          `;
          yield* sql`
            delete from "incomingVerifiedCatalog" as "older"
            using "incomingVerifiedCatalog" as "newer"
            where "older"."barcode" = "newer"."barcode" and "older".ctid < "newer".ctid
          `;

          const replacement = yield* compareVerified(undefined);

          yield* sql`
            delete from "catalogProducts"
            where "verified"
              and not exists (
                select 1 from "incomingVerifiedCatalog" as "incoming"
                where "incoming"."barcode" = "catalogProducts"."barcode"
              )
          `;

          yield* sql`
            insert into "catalogProducts" (${copyColumns})
            select ${copyColumns} from "incomingVerifiedCatalog"
            on conflict ("barcode") do update set
              "name" = excluded."name",
              "brand" = excluded."brand",
              "nutritionBasis" = excluded."nutritionBasis",
              "calories" = excluded."calories",
              "protein" = excluded."protein",
              "carbohydrates" = excluded."carbohydrates",
              "fat" = excluded."fat",
              "sugars" = excluded."sugars",
              "saturatedFat" = excluded."saturatedFat",
              "fibre" = excluded."fibre",
              "salt" = excluded."salt",
              "packageAmount" = excluded."packageAmount",
              "servingAmount" = excluded."servingAmount",
              "uniqueScans" = excluded."uniqueScans",
              "lastModifiedAt" = excluded."lastModifiedAt",
              "verified" = excluded."verified",
              "attribution" = excluded."attribution",
              "sourceId" = excluded."sourceId",
              "aliases" = excluded."aliases",
              "servings" = excluded."servings"
          `;

          return replacement;
        }).pipe(
          sql.withTransaction,
          Effect.catchTag(
            ["SqlError", "SchemaError", "NoSuchElementError"],
            storageError("replaceVerified"),
          ),
        );
      };

      return CatalogImportStore.of({
        replace: (products) =>
          prepare.pipe(
            Effect.andThen(copyInto(products)),
            Effect.andThen(index),
            Effect.andThen(swap),
            Effect.ensuring(Effect.ignore(sql`drop table if exists "nextCatalogProducts"`)),
          ),
        replaceVerified,
      });
    }),
  ),
};
