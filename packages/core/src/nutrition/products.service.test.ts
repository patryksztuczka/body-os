import { UserId } from "@body-os/domain/identity/user";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { ProductReference } from "@body-os/domain/nutrition/product";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";

import { CatalogStorageError } from "./catalog.errors.ts";
import { CatalogStore } from "./catalog.store.ts";
import type { CatalogProductRecord, CatalogStoreApi, WordMatching } from "./catalog.store.ts";
import { PersonalProductStore } from "./personal-product.store.ts";
import type { PersonalProductStoreApi } from "./personal-product.store.ts";
import { ProductsService } from "./products.service.ts";
import { ServingStore } from "./serving.store.ts";
import type { ServingStoreApi } from "./serving.store.ts";

const alice = UserId.make("user-alice");

const skyrFields = {
  calories: 63,
  protein: 12,
  carbohydrates: 3.5,
  fat: 0,
  sugars: 3.5,
  saturatedFat: 0,
  fibre: null,
  salt: 0.13,
};

const skyrValues = new NutritionValues(skyrFields);

const skyr: CatalogProductRecord = {
  barcode: Barcode.make("5900820021474"),
  name: ProductName.make("Skyr naturalny"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: skyrValues,
  packageAmount: 150,
  servingAmount: null,
  uniqueScans: 412,
  lastModifiedAt: null,
};

const correctedSkyr = new PersonalProduct({
  id: PersonalProductId.make("8b0c3f0e-6f1a-4c55-9a43-5d1c2e1f0a11"),
  barcode: skyr.barcode,
  name: ProductName.make("Skyr naturalny"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({ ...skyrFields, calories: 64 }),
  servings: [],
});

const spoon = new Serving({ name: ServingName.make("Łyżka"), amount: 15 });

const searches: Array<{ readonly words: ReadonlyArray<string>; readonly matching: WordMatching }> =
  [];

const noPersonalProducts: Partial<PersonalProductStoreApi> = {
  search: () => Effect.succeed({ count: 0, products: [] }),
  findFirstByBarcode: () => Effect.succeedNone,
};

const noServings: Partial<ServingStoreApi> = {
  listForCatalogProducts: () => Effect.succeed([]),
};

const withStores = (stores: {
  readonly catalog?: Partial<CatalogStoreApi>;
  readonly personal?: Partial<PersonalProductStoreApi>;
  readonly servings?: Partial<ServingStoreApi>;
}) =>
  ProductsService.layer.pipe(
    Layer.provide(Layer.mock(CatalogStore)(stores.catalog ?? {})),
    Layer.provide(Layer.mock(PersonalProductStore)({ ...noPersonalProducts, ...stores.personal })),
    Layer.provide(Layer.mock(ServingStore)({ ...noServings, ...stores.servings })),
  );

describe("ProductsService.search", () => {
  it.effect("answers Personal Products first, then the Catalog with the User's Servings", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("skyr"));

      assert.strictEqual(found.query, "skyr");
      assert.deepStrictEqual(
        found.sections.map((section) => [section._tag, section.count]),
        [
          ["PersonalProductsSection", 1],
          ["CatalogSection", 3],
        ],
      );
      assert.deepStrictEqual(
        found.sections[1]?.products.map((product) => product.servings.map(({ name }) => name)),
        [["Opakowanie", "Łyżka"]],
      );
    }).pipe(
      Effect.provide(
        withStores({
          catalog: { search: () => Effect.succeed({ count: 3, products: [skyr] }) },
          personal: { search: () => Effect.succeed({ count: 1, products: [correctedSkyr] }) },
          servings: {
            listForCatalogProducts: () =>
              Effect.succeed([{ barcode: skyr.barcode, serving: spoon }]),
          },
        }),
      ),
    ),
  );

  it.effect("forgives typos only when no product of either source matches every word", () =>
    Effect.gen(function* () {
      searches.length = 0;
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("Skry Piatnica"), 5);

      assert.deepStrictEqual(searches, [
        { words: ["skry", "piatnica"], matching: "prefix" },
        { words: ["skry", "piatnica"], matching: "similar" },
      ]);
      assert.strictEqual(found.sections[1]?.count, 1);
    }).pipe(
      Effect.provide(
        withStores({
          catalog: {
            search: (_userId, words, matching) =>
              Effect.sync(() => {
                searches.push({ words, matching });

                return matching === "similar"
                  ? { count: 1, products: [skyr] }
                  : { count: 0, products: [] };
              }),
          },
        }),
      ),
    ),
  );

  it.effect("does not forgive typos when only a Personal Product matches", () =>
    Effect.gen(function* () {
      searches.length = 0;
      const products = yield* ProductsService;

      yield* products.search(alice, SearchQuery.make("skyr"));

      assert.deepStrictEqual(
        searches.map(({ matching }) => matching),
        ["prefix"],
      );
    }).pipe(
      Effect.provide(
        withStores({
          catalog: {
            search: (_userId, words, matching) =>
              Effect.sync(() => {
                searches.push({ words, matching });

                return { count: 0, products: [] };
              }),
          },
          personal: { search: () => Effect.succeed({ count: 1, products: [correctedSkyr] }) },
        }),
      ),
    ),
  );

  it.effect("answers empty sections for a query without words, without asking the stores", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("%%"));

      assert.deepStrictEqual(
        found.sections.map(({ count }) => count),
        [0, 0],
      );
    }).pipe(Effect.provide(withStores({}))),
  );
});

describe("ProductsService.findByBarcode", () => {
  it.effect("looks up a UPC-A with and without the leading zero", () => {
    const asked: Array<ReadonlyArray<string>> = [];

    return Effect.gen(function* () {
      const products = yield* ProductsService;

      const product = yield* products.findByBarcode(alice, Barcode.make("590082002147"));

      assert.deepStrictEqual(asked, [["590082002147", "0590082002147"]]);
      assert.strictEqual(product.barcode, "5900820021474");
    }).pipe(
      Effect.provide(
        withStores({
          catalog: {
            findFirstByBarcode: (barcodes) =>
              Effect.sync(() => {
                asked.push(barcodes);

                return Option.some(skyr);
              }),
          },
        }),
      ),
    );
  });

  it.effect("answers the User's Personal Product before the Catalog Product", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const product = yield* products.findByBarcode(alice, skyr.barcode);

      assert.strictEqual(product._tag, "PersonalProduct");
      assert.strictEqual(product.nutritionValues.calories, 64);
    }).pipe(
      Effect.provide(
        withStores({ personal: { findFirstByBarcode: () => Effect.succeedSome(correctedSkyr) } }),
      ),
    ),
  );

  it.effect("fails with ProductNotFoundError when no product has the Barcode", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const error = yield* Effect.flip(
        products.findByBarcode(alice, Barcode.make("5901234123457")),
      );

      assert.strictEqual(error._tag, "ProductNotFoundError");
    }).pipe(
      Effect.provide(withStores({ catalog: { findFirstByBarcode: () => Effect.succeedNone } })),
    ),
  );

  it.effect("passes a storage failure through", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const error = yield* Effect.flip(
        products.findByBarcode(alice, Barcode.make("5901234123457")),
      );

      assert.strictEqual(error._tag, "CatalogStorageError");
    }).pipe(
      Effect.provide(
        withStores({
          catalog: {
            findFirstByBarcode: () =>
              Effect.fail(
                new CatalogStorageError({ operation: "findFirstByBarcode", cause: "down" }),
              ),
          },
        }),
      ),
    ),
  );
});

describe("ProductsService.createPersonalProduct", () => {
  const twarogFields = {
    calories: 133,
    protein: 18,
    carbohydrates: 3.5,
    fat: 4,
    sugars: 3.5,
    saturatedFat: 2.5,
    fibre: null,
    salt: 0.1,
  };

  const twarog = {
    name: ProductName.make("Twaróg półtłusty"),
    barcode: Barcode.make("5900820000165"),
    nutritionBasis: "g" as const,
    nutritionValues: new NutritionValues(twarogFields),
  };

  it.effect("refuses Nutrition Values that do not add up before saving anything", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const field = yield* products
        .createPersonalProduct(alice, {
          ...twarog,
          nutritionValues: new NutritionValues({ ...twarogFields, calories: 556 }),
        })
        .pipe(
          Effect.map(({ name }) => name),
          Effect.catchTag("NutritionValuesInconsistentError", (error) =>
            Effect.succeed(error.field),
          ),
        );

      assert.strictEqual(field, "calories");
    }).pipe(Effect.provide(withStores({}))),
  );

  it.effect("names the Personal Product that already has the Barcode", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const holder = yield* products.createPersonalProduct(alice, twarog).pipe(
        Effect.map(({ id }) => id),
        Effect.catchTag("BarcodeTakenError", (error) => Effect.succeed(error.personalProductId)),
      );

      assert.strictEqual(holder, correctedSkyr.id);
    }).pipe(
      Effect.provide(
        withStores({
          personal: {
            insert: () => Effect.succeedNone,
            findFirstByBarcode: () => Effect.succeedSome(correctedSkyr),
          },
        }),
      ),
    ),
  );
});

describe("ProductsService.addServing", () => {
  it.effect("adds the Serving to the Personal Product that corrected the Catalog Product", () => {
    const saved: Array<ProductReference> = [];

    return Effect.gen(function* () {
      const products = yield* ProductsService;

      yield* products.addServing(
        alice,
        ProductReference.cases.CatalogProduct.make({ barcode: skyr.barcode }),
        spoon,
      );

      assert.deepStrictEqual(saved, [
        ProductReference.cases.PersonalProduct.make({ id: correctedSkyr.id }),
      ]);
    }).pipe(
      Effect.provide(
        withStores({
          personal: {
            findFirstByBarcode: () => Effect.succeedSome(correctedSkyr),
            findById: () => Effect.succeedSome(correctedSkyr),
          },
          servings: {
            save: (_userId, product) =>
              Effect.sync(() => {
                saved.push(product);
              }),
          },
        }),
      ),
    );
  });
});
