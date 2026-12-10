import { CatalogStorageError, CatalogStore } from "@body-os/core/nutrition";
import type { CatalogProductRecord } from "@body-os/core/nutrition";
import { UserId } from "@body-os/domain/identity/user";
import {
  Attribution,
  Brand,
  CatalogCode,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Serving } from "@body-os/domain/nutrition/serving";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import {
  ESCAPED_CHARACTER,
  SIMILAR_WORD_THRESHOLD,
  WORD_END,
  WORD_START,
} from "./product-search.ts";

const NullableNumber = Schema.NullOr(Schema.Finite);

const CatalogSourceId = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(100)).pipe(
  Schema.brand("CatalogSourceId"),
);

const CatalogProductRow = Schema.Struct({
  barcode: CatalogCode,
  name: ProductName,
  brand: Schema.NullOr(Brand),
  nutritionBasis: NutritionBasis,
  calories: Schema.Finite,
  protein: Schema.Finite,
  carbohydrates: Schema.Finite,
  fat: Schema.Finite,
  sugars: NullableNumber,
  saturatedFat: NullableNumber,
  fibre: NullableNumber,
  salt: NullableNumber,
  packageAmount: NullableNumber,
  servingAmount: NullableNumber,
  uniqueScans: Schema.Int,
  lastModifiedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  verified: Schema.Boolean,
  attribution: Attribution,
  sourceId: Schema.NullOr(CatalogSourceId),
  aliases: Schema.String,
  servings: Schema.fromJsonString(Schema.Array(Serving)),
});

const MatchRow = Schema.Struct({ ...CatalogProductRow.fields, matches: Schema.Int });

const SearchRequest = Schema.Struct({
  userId: UserId,
  words: Schema.Array(Schema.String),
  limit: Schema.Int,
});

const toRecord = (row: typeof CatalogProductRow.Type): CatalogProductRecord => ({
  barcode: row.barcode,
  name: row.name,
  brand: row.brand,
  nutritionBasis: row.nutritionBasis,
  nutritionValues: new NutritionValues({
    calories: row.calories,
    protein: row.protein,
    carbohydrates: row.carbohydrates,
    fat: row.fat,
    sugars: row.sugars,
    saturatedFat: row.saturatedFat,
    fibre: row.fibre,
    salt: row.salt,
  }),
  packageAmount: row.packageAmount,
  servingAmount: row.servingAmount,
  uniqueScans: row.uniqueScans,
  lastModifiedAt: row.lastModifiedAt,
  verified: row.verified,
  attribution: row.attribution,
  sourceId: row.sourceId,
  aliases: row.aliases,
  servings: row.servings,
});

const toMatches = (rows: ReadonlyArray<typeof MatchRow.Type>) => ({
  count: rows[0]?.matches ?? 0,
  products: rows.map(toRecord),
});

const storageError = (operation: string) => (cause: unknown) =>
  new CatalogStorageError({ operation, cause });

export const CatalogProductRepository = {
  layer: Layer.effect(
    CatalogStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const columns = sql.literal(
        `"barcode", "name", "brand", "nutritionBasis", "calories", "protein", "carbohydrates", "fat", "sugars", "saturatedFat", "fibre", "salt", "packageAmount", "servingAmount", "uniqueScans", "lastModifiedAt", "verified", "attribution", "sourceId", "aliases", "servings"::text as "servings"`,
      );

      const notReplacedFor = (userId: string) => sql`not exists (
        select 1 from "personalProducts"
        where "personalProducts"."userId" = ${userId}
          and "personalProducts"."barcode" = "catalogProducts"."barcode"
      )`;

      const findPrefixed = SqlSchema.findAll({
        Request: SearchRequest,
        Result: MatchRow,
        execute: ({ userId, words, limit }) => sql`
          with "query" as (
            select regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g') as "pattern"
            from unnest(${words}::text[]) as "word"
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "catalogProducts"
          where "searchText" ~ all (array(select ${WORD_START} || "pattern" from "query"))
            and ${notReplacedFor(userId)}
          order by (
            select count(*) from "query" where "searchText" ~ (${WORD_START} || "pattern" || ${WORD_END})
          ) desc, "verified" desc, "uniqueScans" desc, "barcode"
          limit ${limit}
        `,
      });

      const findSimilar = SqlSchema.findAll({
        Request: SearchRequest,
        Result: MatchRow,
        execute: ({ userId, words, limit }) => sql`
          with "query" as (
            select array(select "catalogSearchText"("word") from unnest(${words}::text[]) as "word") as "words"
          ),
          "scored" as (
            select "catalogProducts".*,
              (select min(word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "similarity",
              (select min(strict_word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "wordSimilarity"
            from "catalogProducts", "query"
            where ${notReplacedFor(userId)}
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "scored"
          where "similarity" >= ${SIMILAR_WORD_THRESHOLD}
          order by "wordSimilarity" desc, "verified" desc, "uniqueScans" desc, "barcode"
          limit ${limit}
        `,
      });

      const findByBarcodes = SqlSchema.findOneOption({
        Request: Schema.Array(CatalogCode),
        Result: CatalogProductRow,
        execute: (barcodes) => sql`
          select ${columns} from "catalogProducts"
          where "barcode" = any(${barcodes}::text[])
          order by array_position(${barcodes}::text[], "barcode")
          limit 1
        `,
      });

      const findAllByBarcodes = SqlSchema.findAll({
        Request: Schema.Array(CatalogCode),
        Result: CatalogProductRow,
        execute: (barcodes) => sql`
          select ${columns} from "catalogProducts" where "barcode" = any(${barcodes}::text[])
        `,
      });

      return CatalogStore.of({
        search: (userId, words, matching, limit) =>
          (matching === "prefix" ? findPrefixed : findSimilar)({ userId, words, limit }).pipe(
            Effect.map(toMatches),
            Effect.mapError(storageError(`search.${matching}`)),
          ),
        findFirstByBarcode: (barcodes) =>
          findByBarcodes(barcodes).pipe(
            Effect.map(Option.map(toRecord)),
            Effect.mapError(storageError("findFirstByBarcode")),
          ),
        findByBarcodes: (barcodes) =>
          findAllByBarcodes(barcodes).pipe(
            Effect.map((rows) => rows.map(toRecord)),
            Effect.mapError(storageError("findByBarcodes")),
          ),
      });
    }),
  ),
};
