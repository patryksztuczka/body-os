import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";

import { CatalogStorageError } from "./catalog.errors.ts";
import { CatalogStore } from "./catalog.store.ts";
import type { CatalogProductRecord, CatalogStoreApi, WordMatching } from "./catalog.store.ts";
import { ProductsService } from "./products.service.ts";

const skyr: CatalogProductRecord = {
  barcode: Barcode.make("5900820021474"),
  name: ProductName.make("Skyr naturalny"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({
    calories: 63,
    protein: 12,
    carbohydrates: 3.5,
    fat: 0,
    sugars: 3.5,
    saturatedFat: 0,
    fibre: null,
    salt: 0.13,
  }),
  packageAmount: 150,
  servingAmount: null,
  uniqueScans: 412,
  lastModifiedAt: null,
};

const searches: Array<{ readonly words: ReadonlyArray<string>; readonly matching: WordMatching }> =
  [];

const withStore = (store: Partial<CatalogStoreApi>) =>
  ProductsService.layer.pipe(Layer.provide(Layer.mock(CatalogStore)(store)));

const findingSimilarOnly = withStore({
  search: (words, matching) =>
    Effect.sync(() => {
      searches.push({ words, matching });

      return matching === "similar" ? { count: 1, products: [skyr] } : { count: 0, products: [] };
    }),
});

describe("ProductsService.search", () => {
  it.effect(
    "answers with the Catalog section and its count, each product with its Attribution",
    () =>
      Effect.gen(function* () {
        const products = yield* ProductsService;

        const found = yield* products.search(SearchQuery.make("skyr"));
        const [section] = found.sections;

        assert.strictEqual(found.query, "skyr");
        assert.strictEqual(section?._tag, "CatalogSection");
        assert.strictEqual(section?.count, 3);
        assert.deepStrictEqual(
          section?.products.map((product) => [product.name, product.attribution]),
          [["Skyr naturalny", "Open Food Facts"]],
        );
        assert.deepStrictEqual(
          section?.products[0]?.servings.map(({ name, amount }) => [name, amount]),
          [["Opakowanie", 150]],
        );
      }).pipe(
        Effect.provide(withStore({ search: () => Effect.succeed({ count: 3, products: [skyr] }) })),
      ),
  );

  it.effect("forgives typos only when no product matches every word", () =>
    Effect.gen(function* () {
      searches.length = 0;
      const products = yield* ProductsService;

      const found = yield* products.search(SearchQuery.make("Skry Piatnica"), 5);

      assert.deepStrictEqual(searches, [
        { words: ["skry", "piatnica"], matching: "prefix" },
        { words: ["skry", "piatnica"], matching: "similar" },
      ]);
      assert.strictEqual(found.sections[0]?.count, 1);
    }).pipe(Effect.provide(findingSimilarOnly)),
  );

  it.effect("answers an empty section for a query without words, without asking the store", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(SearchQuery.make("%%"));

      assert.strictEqual(found.sections[0]?.count, 0);
      assert.deepStrictEqual(found.sections[0]?.products, []);
    }).pipe(Effect.provide(withStore({}))),
  );
});

describe("ProductsService.findByBarcode", () => {
  it.effect("looks up a UPC-A with and without the leading zero", () => {
    const asked: Array<ReadonlyArray<string>> = [];

    return Effect.gen(function* () {
      const products = yield* ProductsService;

      const product = yield* products.findByBarcode(Barcode.make("590082002147"));

      assert.deepStrictEqual(asked, [["590082002147", "0590082002147"]]);
      assert.strictEqual(product.barcode, "5900820021474");
    }).pipe(
      Effect.provide(
        withStore({
          findFirstByBarcode: (barcodes) =>
            Effect.sync(() => {
              asked.push(barcodes);

              return Option.some(skyr);
            }),
        }),
      ),
    );
  });

  it.effect("fails with ProductNotFoundError when no product has the Barcode", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const error = yield* Effect.flip(products.findByBarcode(Barcode.make("5901234123457")));

      assert.strictEqual(error._tag, "ProductNotFoundError");
    }).pipe(Effect.provide(withStore({ findFirstByBarcode: () => Effect.succeedNone }))),
  );

  it.effect("passes a storage failure through", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const error = yield* Effect.flip(products.findByBarcode(Barcode.make("5901234123457")));

      assert.strictEqual(error._tag, "CatalogStorageError");
    }).pipe(
      Effect.provide(
        withStore({
          findFirstByBarcode: () =>
            Effect.fail(
              new CatalogStorageError({ operation: "findFirstByBarcode", cause: "down" }),
            ),
        }),
      ),
    ),
  );
});
