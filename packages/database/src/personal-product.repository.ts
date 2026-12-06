import {
  barcodeCandidates,
  NutritionStorageError,
  PersonalProductStore,
} from "@body-os/core/nutrition";
import type { PersonalProductRecord } from "@body-os/core/nutrition";
import type { UserId } from "@body-os/domain/identity/user";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Serving } from "@body-os/domain/nutrition/serving";
import { Array as Arr, DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { Statement } from "effect/sql";

import {
  ESCAPED_CHARACTER,
  SIMILAR_WORD_THRESHOLD,
  WORD_END,
  WORD_START,
} from "./product-search.ts";

const NullableNumber = Schema.NullOr(Schema.Finite);

const PersonalProductRow = Schema.Struct({
  id: PersonalProductId,
  barcode: Schema.NullOr(Barcode),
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
  servings: Schema.fromJsonString(Schema.Array(Serving)),
});

const MatchRow = Schema.Struct({ ...PersonalProductRow.fields, matches: Schema.Int });

const IdRow = Schema.Struct({ id: PersonalProductId });

const toPersonalProduct = (row: typeof PersonalProductRow.Type) =>
  new PersonalProduct({
    id: row.id,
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
    servings: row.servings,
  });

const decodeRows = <S extends Schema.Top & { readonly DecodingServices: never }>(row: S) =>
  Schema.decodeUnknownEffect(Schema.Array(row));

export const PersonalProductRepository = {
  layer: Layer.effect(
    PersonalProductStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new NutritionStorageError({ operation, cause })));

      const columns = sql`
        p."id", p."barcode", p."name", p."brand", p."nutritionBasis", p."calories", p."protein",
        p."carbohydrates", p."fat", p."sugars", p."saturatedFat", p."fibre", p."salt",
        coalesce((
          select json_agg(json_build_object('name', s."name", 'amount', s."amount") order by s."id")
          from "servings" s
          where s."personalProductId" = p."id"
        ), '[]'::json)::text as "servings"
      `;

      const productsWhere = (condition: Statement.Fragment) =>
        sql`
          select ${columns} from "personalProducts" p
          where ${condition}
          order by lower(p."name"), p."id"
        `.pipe(
          Effect.flatMap(decodeRows(PersonalProductRow)),
          Effect.map(Arr.map(toPersonalProduct)),
        );

      const findById = (userId: UserId, id: PersonalProductId) =>
        productsWhere(sql`p."id" = ${id}::uuid and p."userId" = ${userId}`).pipe(
          Effect.map(Arr.head),
        );

      const toMatches = (rows: ReadonlyArray<typeof MatchRow.Type>) => ({
        count: rows[0]?.matches ?? 0,
        products: rows.map(toPersonalProduct),
      });

      const findPrefixed = (userId: UserId, words: ReadonlyArray<string>, limit: number) =>
        sql`
          with "query" as (
            select regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g') as "pattern"
            from unnest(${words}::text[]) as "word"
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "personalProducts" p
          where p."userId" = ${userId}
            and p."searchText" ~ all (array(select ${WORD_START} || "pattern" from "query"))
          order by (
            select count(*) from "query" where p."searchText" ~ (${WORD_START} || "pattern" || ${WORD_END})
          ) desc, lower(p."name"), p."id"
          limit ${limit}
        `;

      const findSimilar = (userId: UserId, words: ReadonlyArray<string>, limit: number) =>
        sql`
          with "query" as (
            select array(select "catalogSearchText"("word") from unnest(${words}::text[]) as "word") as "words"
          ),
          "scored" as (
            select "personalProducts".*,
              (select min(word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "similarity",
              (select min(strict_word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "wordSimilarity"
            from "personalProducts", "query"
            where "personalProducts"."userId" = ${userId}
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "scored" p
          where p."similarity" >= ${SIMILAR_WORD_THRESHOLD}
          order by p."wordSimilarity" desc, lower(p."name"), p."id"
          limit ${limit}
        `;

      const insertServings = (
        userId: UserId,
        id: PersonalProductId,
        servings: ReadonlyArray<Serving>,
        savedAt: DateTime.Utc,
      ) =>
        Arr.isReadonlyArrayNonEmpty(servings)
          ? sql`
              insert into "servings" ${sql.insert(
                servings.map(({ name, amount }) => ({
                  userId,
                  personalProductId: id,
                  name,
                  amount,
                  createdAt: DateTime.toDateUtc(savedAt),
                })),
              )}
            `.pipe(Effect.asVoid)
          : Effect.void;

      const takeOverFavourites = (record: PersonalProductRecord, id: PersonalProductId) =>
        Option.match(Option.fromNullOr(record.barcode), {
          onNone: () => Effect.void,
          onSome: (barcode) =>
            Effect.gen(function* () {
              const barcodes = barcodeCandidates(barcode);

              yield* sql`
                insert into "favourites" ("userId", "personalProductId", "createdAt")
                select "userId", ${id}::uuid, "createdAt" from "favourites"
                where "userId" = ${record.userId} and "catalogBarcode" = any(${barcodes}::text[])
                on conflict ("userId", "personalProductId") where "personalProductId" is not null
                do nothing
              `;
              yield* sql`
                delete from "favourites"
                where "userId" = ${record.userId} and "catalogBarcode" = any(${barcodes}::text[])
              `;
            }),
        });

      const returnedId = (statement: Statement.Statement<unknown>) =>
        statement.pipe(Effect.flatMap(decodeRows(IdRow)), Effect.map(Arr.head));

      return PersonalProductStore.of({
        search: (userId, words, matching, limit) =>
          (matching === "prefix" ? findPrefixed : findSimilar)(userId, words, limit).pipe(
            Effect.flatMap(decodeRows(MatchRow)),
            Effect.map(toMatches),
            storageError(`search.${matching}`),
          ),

        findById: (userId, id) => findById(userId, id).pipe(storageError("findById")),

        findByIds: (userId, ids) =>
          productsWhere(sql`p."userId" = ${userId} and p."id" = any(${ids}::uuid[])`).pipe(
            storageError("findByIds"),
          ),

        findFirstByBarcode: (userId, barcodes) =>
          sql`
            select ${columns} from "personalProducts" p
            where p."userId" = ${userId} and p."barcode" = any(${barcodes}::text[])
            order by array_position(${barcodes}::text[], p."barcode")
            limit 1
          `.pipe(
            Effect.flatMap(decodeRows(PersonalProductRow)),
            Effect.map((rows) => Option.map(Arr.head(rows), toPersonalProduct)),
            storageError("findFirstByBarcode"),
          ),

        insert: (record, servings) =>
          Effect.gen(function* () {
            const values = record.nutritionValues;

            const inserted = yield* returnedId(sql`
              insert into "personalProducts" ${sql.insert({
                userId: record.userId,
                barcode: record.barcode,
                name: record.name,
                brand: record.brand,
                nutritionBasis: record.nutritionBasis,
                calories: values.calories,
                protein: values.protein,
                carbohydrates: values.carbohydrates,
                fat: values.fat,
                sugars: values.sugars,
                saturatedFat: values.saturatedFat,
                fibre: values.fibre,
                salt: values.salt,
                createdAt: DateTime.toDateUtc(record.savedAt),
                updatedAt: DateTime.toDateUtc(record.savedAt),
              })}
              on conflict ("userId", "barcode") where "barcode" is not null do nothing
              returning "id"
            `);

            if (Option.isNone(inserted)) {
              return Option.none<PersonalProduct>();
            }

            yield* insertServings(record.userId, inserted.value.id, servings, record.savedAt);
            yield* takeOverFavourites(record, inserted.value.id);

            return yield* findById(record.userId, inserted.value.id);
          }).pipe(sql.withTransaction, storageError("insert")),

        replace: (id, record) =>
          Effect.gen(function* () {
            const values = record.nutritionValues;

            const updated = yield* returnedId(sql`
              update "personalProducts"
              set "barcode" = ${record.barcode}, "name" = ${record.name}, "brand" = ${record.brand},
                "nutritionBasis" = ${record.nutritionBasis}, "calories" = ${values.calories},
                "protein" = ${values.protein}, "carbohydrates" = ${values.carbohydrates},
                "fat" = ${values.fat}, "sugars" = ${values.sugars},
                "saturatedFat" = ${values.saturatedFat}, "fibre" = ${values.fibre},
                "salt" = ${values.salt}, "updatedAt" = ${DateTime.toDateUtc(record.savedAt)}
              where "id" = ${id}::uuid and "userId" = ${record.userId}
              returning "id"
            `);

            if (Option.isNone(updated)) {
              return Option.none<PersonalProduct>();
            }

            yield* takeOverFavourites(record, id);

            return yield* findById(record.userId, id);
          }).pipe(sql.withTransaction, storageError("replace")),

        remove: (userId, id) =>
          returnedId(sql`
            delete from "personalProducts" where "id" = ${id}::uuid and "userId" = ${userId}
            returning "id"
          `).pipe(Effect.map(Option.isSome), storageError("remove")),
      });
    }),
  ),
};
