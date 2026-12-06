import { UserId } from "@body-os/domain/identity/user";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { ProductNotFoundError } from "@body-os/domain/nutrition/nutrition.errors";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { FavouriteStore } from "./favourite.store.ts";
import { FavouritesService } from "./favourites.service.ts";
import { ProductsService } from "./products.service.ts";

const alice = UserId.make("user-alice");

const gone = FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900000000000") });

const removed: Array<FoodReference> = [];

const ProductGone = FavouritesService.layer.pipe(
  Layer.provide(
    Layer.mock(ProductsService)({
      findFood: (_userId, product) =>
        Effect.fail(
          new ProductNotFoundError({
            barcode: FoodReference.match(product, {
              CatalogProduct: ({ barcode }) => barcode,
              PersonalProduct: () => Barcode.make("5900000000000"),
              Recipe: () => Barcode.make("5900000000000"),
            }),
          }),
        ),
    }),
  ),
  Layer.provide(
    Layer.mock(FavouriteStore)({
      remove: (_userId, food) =>
        Effect.sync(() => {
          removed.push(food);
        }),
    }),
  ),
);

describe("FavouritesService.setFavourite", () => {
  it.effect("refuses to star a product that does not exist", () =>
    Effect.gen(function* () {
      const favourites = yield* FavouritesService;

      const error = yield* Effect.flip(favourites.setFavourite(alice, gone, true));

      assert.strictEqual(error._tag, "ProductNotFoundError");
    }).pipe(Effect.provide(ProductGone)),
  );

  it.effect("unstars a product that left the Catalog", () =>
    Effect.gen(function* () {
      removed.length = 0;
      const favourites = yield* FavouritesService;

      yield* favourites.setFavourite(alice, gone, false);

      assert.deepStrictEqual(removed, [gone]);
    }).pipe(Effect.provide(ProductGone)),
  );
});
