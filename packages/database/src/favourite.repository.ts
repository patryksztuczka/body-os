import { FavouriteStore, NutritionStorageError } from "@body-os/core/nutrition";
import { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";

const FavouriteRow = Schema.Struct({
  catalogBarcode: Schema.NullOr(CatalogCode),
  personalProductId: Schema.NullOr(PersonalProductId),
  recipeId: Schema.NullOr(RecipeId),
});

const toReference = ({
  catalogBarcode,
  personalProductId,
  recipeId,
}: typeof FavouriteRow.Type): ReadonlyArray<FoodReference> => {
  if (catalogBarcode !== null) {
    return [FoodReference.cases.CatalogProduct.make({ barcode: catalogBarcode })];
  }

  if (personalProductId !== null) {
    return [FoodReference.cases.PersonalProduct.make({ id: personalProductId })];
  }

  return recipeId === null ? [] : [FoodReference.cases.Recipe.make({ id: recipeId })];
};

export const FavouriteRepository = {
  layer: Layer.effect(
    FavouriteStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new NutritionStorageError({ operation, cause })));

      return FavouriteStore.of({
        add: (userId, food, starredAt) => {
          const createdAt = DateTime.toDateUtc(starredAt);

          return FoodReference.match(food, {
            CatalogProduct: ({ barcode }) => sql`
              insert into "favourites" ("userId", "catalogBarcode", "createdAt")
              values (${userId}, ${barcode}, ${createdAt})
              on conflict ("userId", "catalogBarcode") where "catalogBarcode" is not null do nothing
            `,
            PersonalProduct: ({ id }) => sql`
              insert into "favourites" ("userId", "personalProductId", "createdAt")
              values (${userId}, ${id}::uuid, ${createdAt})
              on conflict ("userId", "personalProductId") where "personalProductId" is not null
              do nothing
            `,
            Recipe: ({ id }) => sql`
              insert into "favourites" ("userId", "recipeId", "createdAt")
              values (${userId}, ${id}::uuid, ${createdAt})
              on conflict ("userId", "recipeId") where "recipeId" is not null do nothing
            `,
          }).pipe(Effect.asVoid, storageError("add"));
        },

        remove: (userId, food) =>
          FoodReference.match(food, {
            CatalogProduct: ({ barcode }) => sql`
              delete from "favourites" where "userId" = ${userId} and "catalogBarcode" = ${barcode}
            `,
            PersonalProduct: ({ id }) => sql`
              delete from "favourites"
              where "userId" = ${userId} and "personalProductId" = ${id}::uuid
            `,
            Recipe: ({ id }) => sql`
              delete from "favourites" where "userId" = ${userId} and "recipeId" = ${id}::uuid
            `,
          }).pipe(Effect.asVoid, storageError("remove")),

        list: (userId) =>
          sql`
            select "catalogBarcode", "personalProductId"::text as "personalProductId",
              "recipeId"::text as "recipeId"
            from "favourites"
            where "userId" = ${userId}
            order by "createdAt" desc, "id" desc
          `.pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(FavouriteRow))),
            Effect.map((rows) => rows.flatMap(toReference)),
            storageError("list"),
          ),
      });
    }),
  ),
};
