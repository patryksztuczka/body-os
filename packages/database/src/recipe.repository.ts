import { NutritionStorageError, RecipeStore } from "@body-os/core/nutrition";
import type { RecipeRecord } from "@body-os/core/nutrition";
import { Brand, CatalogCode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Ingredient, recipeOf } from "@body-os/domain/nutrition/recipe";
import { ServingName } from "@body-os/domain/nutrition/serving";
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

const IngredientRow = Schema.Struct({
  catalogBarcode: Schema.NullOr(CatalogCode),
  personalProductId: Schema.NullOr(PersonalProductId),
  foodRecipeId: Schema.NullOr(RecipeId),
  name: ProductName,
  brand: Schema.NullOr(Brand),
  amount: Schema.Finite,
  servingName: Schema.NullOr(ServingName),
  servingCount: NullableNumber,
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

const RecipeRow = Schema.Struct({
  id: RecipeId,
  name: ProductName,
  cookedWeight: Schema.Finite,
  servingCount: Schema.Int,
  ingredients: Schema.fromJsonString(Schema.Array(IngredientRow)),
});

const MatchRow = Schema.Struct({ ...RecipeRow.fields, matches: Schema.Int });

const IdRow = Schema.Struct({ id: RecipeId });

const decodeRows = <S extends Schema.Top & { readonly DecodingServices: never }>(row: S) =>
  Schema.decodeUnknownEffect(Schema.Array(row));

const foodOf = (row: typeof IngredientRow.Type): ReadonlyArray<FoodReference> => {
  if (row.catalogBarcode !== null) {
    return [FoodReference.cases.CatalogProduct.make({ barcode: row.catalogBarcode })];
  }

  if (row.personalProductId !== null) {
    return [FoodReference.cases.PersonalProduct.make({ id: row.personalProductId })];
  }

  return row.foodRecipeId === null
    ? []
    : [FoodReference.cases.Recipe.make({ id: row.foodRecipeId })];
};

const toIngredient = (row: typeof IngredientRow.Type): ReadonlyArray<Ingredient> =>
  foodOf(row).map(
    (food) =>
      new Ingredient({
        food,
        name: row.name,
        brand: row.brand,
        amount: row.amount,
        serving:
          row.servingName === null || row.servingCount === null
            ? null
            : new LoggedServing({ name: row.servingName, count: row.servingCount }),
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

const toRecipe = (row: typeof RecipeRow.Type) =>
  recipeOf({
    id: row.id,
    name: row.name,
    ingredients: row.ingredients.flatMap(toIngredient),
    cookedWeight: row.cookedWeight,
    servingCount: row.servingCount,
  });

const ingredientColumns = (recipeId: RecipeId, ingredient: Ingredient, position: number) => {
  const values = ingredient.nutritionValues;

  return {
    recipeId,
    position,
    ...FoodReference.match<{
      readonly catalogBarcode: CatalogCode | null;
      readonly personalProductId: PersonalProductId | null;
      readonly foodRecipeId: RecipeId | null;
    }>(ingredient.food, {
      CatalogProduct: ({ barcode }) => ({
        catalogBarcode: barcode,
        personalProductId: null,
        foodRecipeId: null,
      }),
      PersonalProduct: ({ id }) => ({
        catalogBarcode: null,
        personalProductId: id,
        foodRecipeId: null,
      }),
      Recipe: ({ id }) => ({ catalogBarcode: null, personalProductId: null, foodRecipeId: id }),
    }),
    name: ingredient.name,
    brand: ingredient.brand,
    amount: ingredient.amount,
    servingName: ingredient.serving?.name ?? null,
    servingCount: ingredient.serving?.count ?? null,
    nutritionBasis: ingredient.nutritionBasis,
    calories: values.calories,
    protein: values.protein,
    carbohydrates: values.carbohydrates,
    fat: values.fat,
    sugars: values.sugars,
    saturatedFat: values.saturatedFat,
    fibre: values.fibre,
    salt: values.salt,
  };
};

export const RecipeRepository = {
  layer: Layer.effect(
    RecipeStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new NutritionStorageError({ operation, cause })));

      const columns = sql`
        r."id", r."name", r."cookedWeight", r."servingCount",
        coalesce((
          select json_agg(i order by i."position")
          from "ingredients" i
          where i."recipeId" = r."id"
        ), '[]'::json)::text as "ingredients"
      `;

      const recipesWhere = (condition: Statement.Fragment) =>
        sql`
          select ${columns} from "recipes" r
          where ${condition}
          order by lower(r."name"), r."id"
        `.pipe(Effect.flatMap(decodeRows(RecipeRow)), Effect.map(Arr.map(toRecipe)));

      const findById = (userId: string, id: RecipeId) =>
        recipesWhere(sql`r."id" = ${id}::uuid and r."userId" = ${userId}`).pipe(
          Effect.map(Arr.head),
        );

      const findPrefixed = (userId: string, words: ReadonlyArray<string>, limit: number) =>
        sql`
          with "query" as (
            select regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g') as "pattern"
            from unnest(${words}::text[]) as "word"
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "recipes" r
          where r."userId" = ${userId}
            and r."searchText" ~ all (array(select ${WORD_START} || "pattern" from "query"))
          order by (
            select count(*) from "query" where r."searchText" ~ (${WORD_START} || "pattern" || ${WORD_END})
          ) desc, lower(r."name"), r."id"
          limit ${limit}
        `;

      const findSimilar = (userId: string, words: ReadonlyArray<string>, limit: number) =>
        sql`
          with "query" as (
            select array(select "catalogSearchText"("word") from unnest(${words}::text[]) as "word") as "words"
          ),
          "scored" as (
            select "recipes".*,
              (select min(word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "similarity",
              (select min(strict_word_similarity("word", "searchText")) from unnest("query"."words") as "word") as "wordSimilarity"
            from "recipes", "query"
            where "recipes"."userId" = ${userId}
          )
          select ${columns}, (count(*) over ())::int as "matches"
          from "scored" r
          where r."similarity" >= ${SIMILAR_WORD_THRESHOLD}
          order by r."wordSimilarity" desc, lower(r."name"), r."id"
          limit ${limit}
        `;

      const insertIngredients = (id: RecipeId, ingredients: ReadonlyArray<Ingredient>) =>
        Arr.isReadonlyArrayNonEmpty(ingredients)
          ? sql`
              insert into "ingredients" ${sql.insert(
                ingredients.map((ingredient, position) =>
                  ingredientColumns(id, ingredient, position),
                ),
              )}
            `.pipe(Effect.asVoid)
          : Effect.void;

      const returnedId = (statement: Statement.Statement<unknown>) =>
        statement.pipe(Effect.flatMap(decodeRows(IdRow)), Effect.map(Arr.head));

      const stored = (record: RecipeRecord, id: RecipeId) =>
        Effect.gen(function* () {
          yield* insertIngredients(id, record.ingredients);

          return yield* findById(record.userId, id);
        });

      return RecipeStore.of({
        search: (userId, words, matching, limit) =>
          (matching === "prefix" ? findPrefixed : findSimilar)(userId, words, limit).pipe(
            Effect.flatMap(decodeRows(MatchRow)),
            Effect.map((rows) => ({ count: rows[0]?.matches ?? 0, recipes: rows.map(toRecipe) })),
            storageError(`search.${matching}`),
          ),

        findByIds: (userId, ids) =>
          recipesWhere(sql`r."userId" = ${userId} and r."id" = any(${ids}::uuid[])`).pipe(
            storageError("findByIds"),
          ),

        list: (userId) => recipesWhere(sql`r."userId" = ${userId}`).pipe(storageError("list")),

        insert: (record) =>
          Effect.gen(function* () {
            const savedAt = DateTime.toDateUtc(record.savedAt);

            const inserted = yield* returnedId(sql`
              insert into "recipes" ${sql.insert({
                userId: record.userId,
                name: record.name,
                cookedWeight: record.cookedWeight,
                servingCount: record.servingCount,
                createdAt: savedAt,
                updatedAt: savedAt,
              })}
              returning "id"
            `);

            if (Option.isNone(inserted)) {
              return yield* Effect.die(new Error("Recipe insert returned no id"));
            }

            const recipe = yield* stored(record, inserted.value.id);

            if (Option.isNone(recipe)) {
              return yield* Effect.die(new Error("Recipe insert is not readable back"));
            }

            return recipe.value;
          }).pipe(sql.withTransaction, storageError("insert")),

        replace: (id, record) =>
          Effect.gen(function* () {
            const updated = yield* returnedId(sql`
              update "recipes"
              set "name" = ${record.name}, "cookedWeight" = ${record.cookedWeight},
                "servingCount" = ${record.servingCount},
                "updatedAt" = ${DateTime.toDateUtc(record.savedAt)}
              where "id" = ${id}::uuid and "userId" = ${record.userId}
              returning "id"
            `);

            if (Option.isNone(updated)) {
              return Option.none();
            }

            yield* sql`delete from "ingredients" where "recipeId" = ${id}::uuid`;

            return yield* stored(record, id);
          }).pipe(sql.withTransaction, storageError("replace")),

        remove: (userId, id) =>
          returnedId(sql`
            delete from "recipes" where "id" = ${id}::uuid and "userId" = ${userId}
            returning "id"
          `).pipe(Effect.map(Option.isSome), storageError("remove")),
      });
    }),
  ),
};
