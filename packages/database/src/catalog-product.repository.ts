import { CatalogStorageError, CatalogStore } from "@body-os/core/nutrition";
import type { CatalogProductRecord } from "@body-os/core/nutrition";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const SIMILAR_WORD_THRESHOLD = 0.4;

const WORD_START = "(^|[^[:alnum:]])";

const WORD_END = "([^[:alnum:]]|$)";

const ESCAPED_CHARACTER = String.raw`\\\1`;

const NullableNumber = Schema.NullOr(Schema.Finite);

const CatalogProductRow = Schema.Struct({
  barcode: Barcode,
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
});

const MatchRow = Schema.Struct({ ...CatalogProductRow.fields, matches: Schema.Int });

const SearchRequest = Schema.Struct({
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
        `"barcode", "name", "brand", "nutritionBasis", "calories", "protein", "carbohydrates", "fat", "sugars", "saturatedFat", "fibre", "salt", "packageAmount", "servingAmount", "uniqueScans", "lastModifiedAt"`,
      );

      const findPrefixed = SqlSchema.findAll({
        Request: SearchRequest,
        Result: MatchRow,
        execute: ({ words, limit }) => sql`
          with "query" as (
            select regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g') as "pattern"
            from unnest(${words}::text[]) as "word"
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "catalogProducts"
          where "searchText" ~ all (array(select ${WORD_START} || "pattern" from "query"))
          order by (
            select count(*) from "query" where "searchText" ~ (${WORD_START} || "pattern" || ${WORD_END})
          ) desc, "uniqueScans" desc, "barcode"
          limit ${limit}
        `,
      });

      const findSimilar = SqlSchema.findAll({
        Request: SearchRequest,
        Result: MatchRow,
        execute: ({ words, limit }) => sql`
          with "query" as (
            select array(select "catalogSearchText"("word") from unnest(${words}::text[]) as "word") as "words"
          ),
          "scored" as (
            select "catalogProducts".*,
              (select min(word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "similarity",
              (select min(strict_word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "wordSimilarity"
            from "catalogProducts", "query"
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "scored"
          where "similarity" >= ${SIMILAR_WORD_THRESHOLD}
          order by "wordSimilarity" desc, "uniqueScans" desc, "barcode"
          limit ${limit}
        `,
      });

      const findByBarcodes = SqlSchema.findOneOption({
        Request: Schema.Array(Barcode),
        Result: CatalogProductRow,
        execute: (barcodes) => sql`
          select ${columns} from "catalogProducts"
          where "barcode" = any(${barcodes}::text[])
          order by array_position(${barcodes}::text[], "barcode")
          limit 1
        `,
      });

      return CatalogStore.of({
        search: (words, matching, limit) =>
          (matching === "prefix" ? findPrefixed : findSimilar)({ words, limit }).pipe(
            Effect.map(toMatches),
            Effect.mapError(storageError(`search.${matching}`)),
          ),
        findFirstByBarcode: (barcodes) =>
          findByBarcodes(barcodes).pipe(
            Effect.map(Option.map(toRecord)),
            Effect.mapError(storageError("findFirstByBarcode")),
          ),
      });
    }),
  ),
};
