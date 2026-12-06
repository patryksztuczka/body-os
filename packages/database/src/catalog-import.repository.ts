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

const copyValue = (value: string | number | null) =>
  value === null ? NULL : copyText(String(value));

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
  ]
    .map(copyValue)
    .join("\t")}\n`;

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
        yield* sql`analyze "nextCatalogProducts"`;
      }).pipe(Effect.mapError(storageError("index")));

      const compare = SqlSchema.findOne({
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
          full join "catalogProducts" as "current" on "current"."barcode" = "next"."barcode"
        `,
      });

      const swap = Effect.gen(function* () {
        yield* sql`lock table "catalogProducts" in access exclusive mode`;

        const replacement = yield* compare(undefined);

        if (replacement.loaded === 0) {
          return yield* new CatalogDumpEmptyError({});
        }

        yield* sql`drop table "catalogProducts"`;
        yield* sql`alter table "nextCatalogProducts" rename to "catalogProducts"`;
        yield* sql`alter index "nextCatalogProducts_pkey" rename to "catalogProducts_pkey"`;
        yield* sql`
          alter index "nextCatalogProducts_searchText_idx"
          rename to "catalogProducts_searchText_idx"
        `;

        return replacement;
      }).pipe(
        sql.withTransaction,
        Effect.catchTag(["SqlError", "SchemaError", "NoSuchElementError"], storageError("swap")),
      );

      return CatalogImportStore.of({
        replace: (products) =>
          prepare.pipe(
            Effect.andThen(copyInto(products)),
            Effect.andThen(index),
            Effect.andThen(swap),
            Effect.ensuring(Effect.ignore(sql`drop table if exists "nextCatalogProducts"`)),
          ),
      });
    }),
  ),
};
