import { FoodEntryStore, NutritionStorageError } from "@body-os/core/nutrition";
import type { EatenFood } from "@body-os/core/nutrition";
import type { UserId } from "@body-os/domain/identity/user";
import { Brand, CatalogCode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { FoodEntry, FoodEntryId, LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { Meal } from "@body-os/domain/nutrition/meal";
import { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, DateTime, Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { Statement } from "effect/sql";

import { ESCAPED_CHARACTER, SIMILAR_WORD_THRESHOLD, WORD_START } from "./product-search.ts";

const MILLISECONDS_PER_MINUTE = 60_000;

const NullableNumber = Schema.NullOr(Schema.Finite);

const EatenFoodRow = Schema.Struct({
  catalogBarcode: Schema.NullOr(CatalogCode),
  personalProductId: Schema.NullOr(PersonalProductId),
  recipeId: Schema.NullOr(RecipeId),
  amount: Schema.Finite,
  servingName: Schema.NullOr(ServingName),
  servingCount: NullableNumber,
  eatenAt: Schema.DateTimeUtcFromDate,
  eatenAtOffsetMinutes: Schema.Int,
});

const FoodEntryRow = Schema.Struct({
  ...EatenFoodRow.fields,
  id: FoodEntryId,
  day: Day,
  meal: Meal,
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
});

const MatchRow = Schema.Struct({ ...EatenFoodRow.fields, matches: Schema.Int });

const decodeRows = <S extends Schema.Top & { readonly DecodingServices: never }>(row: S) =>
  Schema.decodeUnknownEffect(Schema.Array(row));

const eatenAtOf = (row: typeof EatenFoodRow.Type) =>
  DateTime.makeZonedUnsafe(row.eatenAt, {
    timeZone: DateTime.zoneMakeOffset(row.eatenAtOffsetMinutes * MILLISECONDS_PER_MINUTE),
  });

const foodOf = (row: typeof EatenFoodRow.Type): ReadonlyArray<FoodReference> => {
  if (row.catalogBarcode !== null) {
    return [FoodReference.cases.CatalogProduct.make({ barcode: row.catalogBarcode })];
  }

  if (row.personalProductId !== null) {
    return [FoodReference.cases.PersonalProduct.make({ id: row.personalProductId })];
  }

  return row.recipeId === null ? [] : [FoodReference.cases.Recipe.make({ id: row.recipeId })];
};

const servingOf = (row: typeof EatenFoodRow.Type) =>
  row.servingName === null || row.servingCount === null
    ? null
    : new LoggedServing({ name: row.servingName, count: row.servingCount });

const toEatenFood = (row: typeof EatenFoodRow.Type): ReadonlyArray<EatenFood> =>
  foodOf(row).map((food) => ({
    food,
    amount: row.amount,
    serving: servingOf(row),
    eatenAt: eatenAtOf(row),
  }));

const toFoodEntry = (row: typeof FoodEntryRow.Type): ReadonlyArray<FoodEntry> =>
  foodOf(row).map(
    (food) =>
      new FoodEntry({
        id: row.id,
        day: row.day,
        meal: row.meal,
        eatenAt: eatenAtOf(row),
        food,
        name: row.name,
        brand: row.brand,
        amount: row.amount,
        serving: servingOf(row),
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
      }),
  );

const columnsOf = (userId: UserId, entry: FoodEntry, at: DateTime.Utc) => {
  const values = entry.nutritionValues;

  return {
    userId,
    id: entry.id,
    day: entry.day,
    meal: entry.meal,
    eatenAt: DateTime.toDateUtc(entry.eatenAt),
    eatenAtOffsetMinutes: Math.round(DateTime.zonedOffset(entry.eatenAt) / MILLISECONDS_PER_MINUTE),
    ...FoodReference.match<{
      readonly catalogBarcode: CatalogCode | null;
      readonly personalProductId: PersonalProductId | null;
      readonly recipeId: RecipeId | null;
    }>(entry.food, {
      CatalogProduct: ({ barcode }) => ({
        catalogBarcode: barcode,
        personalProductId: null,
        recipeId: null,
      }),
      PersonalProduct: ({ id }) => ({
        catalogBarcode: null,
        personalProductId: id,
        recipeId: null,
      }),
      Recipe: ({ id }) => ({ catalogBarcode: null, personalProductId: null, recipeId: id }),
    }),
    name: entry.name,
    brand: entry.brand,
    amount: entry.amount,
    servingName: entry.serving?.name ?? null,
    servingCount: entry.serving?.count ?? null,
    nutritionBasis: entry.nutritionBasis,
    calories: values.calories,
    protein: values.protein,
    carbohydrates: values.carbohydrates,
    fat: values.fat,
    sugars: values.sugars,
    saturatedFat: values.saturatedFat,
    fibre: values.fibre,
    salt: values.salt,
    loggedAt: DateTime.toDateUtc(at),
    updatedAt: DateTime.toDateUtc(at),
  };
};

export const FoodEntryRepository = {
  layer: Layer.effect(
    FoodEntryStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new NutritionStorageError({ operation, cause })));

      const eatenColumns = sql.literal(
        `"catalogBarcode", "personalProductId"::text as "personalProductId", "recipeId"::text as "recipeId", "amount", "servingName", "servingCount", "eatenAt", "eatenAtOffsetMinutes"`,
      );

      const entryColumns = sql.literal(
        `"id"::text as "id", to_char("day", 'YYYY-MM-DD') as "day", "meal", "name", "brand", "nutritionBasis", "calories", "protein", "carbohydrates", "fat", "sugars", "saturatedFat", "fibre", "salt"`,
      );

      const entriesWhere = (condition: Statement.Fragment) =>
        sql`
          select ${eatenColumns}, ${entryColumns} from "foodEntries"
          where ${condition}
          order by "eatenAt", "loggedAt", "id"
        `.pipe(Effect.flatMap(decodeRows(FoodEntryRow)), Effect.map(Arr.flatMap(toFoodEntry)));

      const lastEatenOf = (userId: UserId, condition: Statement.Fragment, limit: number) => sql`
        with "lastEaten" as (
          select distinct on ("catalogBarcode", "personalProductId", "recipeId") *
          from "foodEntries"
          where "userId" = ${userId} and ${condition}
          order by "catalogBarcode", "personalProductId", "recipeId", "eatenAt" desc, "loggedAt" desc
        )
        select ${eatenColumns}, (count(*) over ())::int as "matches"
        from "lastEaten"
        order by "eatenAt" desc, "loggedAt" desc
        limit ${limit}
      `;

      const prefixMatch = (words: ReadonlyArray<string>) => sql`
        "searchText" ~ all (array(
          select ${WORD_START} || regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g')
          from unnest(${words}::text[]) as "word"
        ))
      `;

      const similarMatch = (words: ReadonlyArray<string>) => sql`
        (
          select min(word_similarity("catalogSearchText"("word"), "searchText"))
          from unnest(${words}::text[]) as "word"
        ) >= ${SIMILAR_WORD_THRESHOLD}
      `;

      return FoodEntryStore.of({
        findByIds: (userId, ids) =>
          entriesWhere(sql`"userId" = ${userId} and "id" = any(${ids}::uuid[])`).pipe(
            storageError("findByIds"),
          ),

        insert: (userId, entries, loggedAt) =>
          Arr.isReadonlyArrayNonEmpty(entries)
            ? sql`
                insert into "foodEntries" ${sql.insert(
                  entries.map((entry) => columnsOf(userId, entry, loggedAt)),
                )}
                on conflict ("userId", "id") do nothing
              `.pipe(Effect.asVoid, storageError("insert"))
            : Effect.void,

        update: (userId, entries, updatedAt) =>
          Effect.forEach(
            entries,
            (entry) => {
              const columns = columnsOf(userId, entry, updatedAt);

              return sql`
                update "foodEntries"
                set "day" = ${columns.day}, "meal" = ${columns.meal},
                  "eatenAt" = ${columns.eatenAt},
                  "eatenAtOffsetMinutes" = ${columns.eatenAtOffsetMinutes},
                  "amount" = ${columns.amount}, "servingName" = ${columns.servingName},
                  "servingCount" = ${columns.servingCount}, "updatedAt" = ${columns.updatedAt}
                where "userId" = ${userId} and "id" = ${entry.id}::uuid
              `;
            },
            { discard: true },
          ).pipe(sql.withTransaction, storageError("update")),

        remove: (userId, id) =>
          sql`delete from "foodEntries" where "userId" = ${userId} and "id" = ${id}::uuid`.pipe(
            Effect.asVoid,
            storageError("remove"),
          ),

        listBetween: (userId, from, to) =>
          entriesWhere(sql`"userId" = ${userId} and "day" between ${from} and ${to}`).pipe(
            storageError("listBetween"),
          ),

        listEatenSince: (userId, since, limit) =>
          lastEatenOf(userId, sql`"eatenAt" >= ${DateTime.toDateUtc(since)}`, limit).pipe(
            Effect.flatMap(decodeRows(MatchRow)),
            Effect.map(Arr.flatMap(toEatenFood)),
            storageError("listEatenSince"),
          ),

        searchEaten: (userId, words, matching, limit) =>
          lastEatenOf(
            userId,
            matching === "prefix" ? prefixMatch(words) : similarMatch(words),
            limit,
          ).pipe(
            Effect.flatMap(decodeRows(MatchRow)),
            Effect.map((rows) => ({
              count: rows[0]?.matches ?? 0,
              foods: rows.flatMap(toEatenFood),
            })),
            storageError(`search.${matching}`),
          ),
      });
    }),
  ),
};
