import { NutritionStorageError, ServingStore } from "@body-os/core/nutrition";
import { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { ProductReference } from "@body-os/domain/nutrition/product";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { DateTime, Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";

const CatalogServingRow = Schema.Struct({
  barcode: CatalogCode,
  name: ServingName,
  amount: Schema.Finite,
});

export const ServingRepository = {
  layer: Layer.effect(
    ServingStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new NutritionStorageError({ operation, cause })));

      return ServingStore.of({
        save: (userId, product, serving, savedAt) => {
          const createdAt = DateTime.toDateUtc(savedAt);

          return ProductReference.match(product, {
            CatalogProduct: ({ barcode }) => sql`
              insert into "servings" ("userId", "catalogBarcode", "name", "amount", "createdAt")
              values (${userId}, ${barcode}, ${serving.name}, ${serving.amount}, ${createdAt})
              on conflict ("userId", "catalogBarcode", lower("name")) where "catalogBarcode" is not null
              do update set "name" = excluded."name", "amount" = excluded."amount"
            `,
            PersonalProduct: ({ id }) => sql`
              insert into "servings" ("userId", "personalProductId", "name", "amount", "createdAt")
              values (${userId}, ${id}::uuid, ${serving.name}, ${serving.amount}, ${createdAt})
              on conflict ("personalProductId", lower("name")) where "personalProductId" is not null
              do update set "name" = excluded."name", "amount" = excluded."amount"
            `,
          }).pipe(Effect.asVoid, storageError("save"));
        },

        listForCatalogProducts: (userId, barcodes) =>
          sql`
            select "catalogBarcode" as "barcode", "name", "amount" from "servings"
            where "userId" = ${userId} and "catalogBarcode" = any(${barcodes}::text[])
            order by "id"
          `.pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(CatalogServingRow))),
            Effect.map((rows) =>
              rows.map(({ barcode, name, amount }) => ({
                barcode,
                serving: new Serving({ name, amount }),
              })),
            ),
            storageError("listForCatalogProducts"),
          ),
      });
    }),
  ),
};
