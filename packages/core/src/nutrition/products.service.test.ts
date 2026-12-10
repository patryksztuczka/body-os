import { UserId } from "@body-os/domain/identity/user";
import {
  ATTRIBUTION,
  Barcode,
  Brand,
  CatalogSlug,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { FoodSearchSection, SearchQuery } from "@body-os/domain/nutrition/food-search";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Product, ProductReference } from "@body-os/domain/nutrition/product";
import { Ingredient, recipeOf } from "@body-os/domain/nutrition/recipe";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";

import { CatalogStorageError } from "./catalog.errors.ts";
import { CatalogStore } from "./catalog.store.ts";
import type { CatalogProductRecord, CatalogStoreApi, WordMatching } from "./catalog.store.ts";
import { FoodEntryStore } from "./food-entry.store.ts";
import type { FoodEntryStoreApi } from "./food-entry.store.ts";
import { PersonalProductStore } from "./personal-product.store.ts";
import type { PersonalProductStoreApi } from "./personal-product.store.ts";
import { ProductsService } from "./products.service.ts";
import { RecipeStore } from "./recipe.store.ts";
import type { RecipeStoreApi } from "./recipe.store.ts";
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

const skyrBarcode = Barcode.make("5900820021474");

const skyr: CatalogProductRecord = {
  barcode: skyrBarcode,
  name: ProductName.make("Skyr naturalny"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: skyrValues,
  packageAmount: 150,
  servingAmount: null,
  uniqueScans: 412,
  lastModifiedAt: null,
  verified: false,
  attribution: ATTRIBUTION,
  sourceId: null,
  aliases: "",
  servings: [],
};

const grahamBread: CatalogProductRecord = {
  barcode: CatalogSlug.make("chleb-graham"),
  name: ProductName.make("Chleb pszenny pełnoziarnisty"),
  brand: null,
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({
    calories: 252,
    protein: 12.4,
    carbohydrates: 36.7,
    fat: 3.5,
    sugars: 4.3,
    saturatedFat: 0.7,
    fibre: 6,
    salt: 1.14,
  }),
  packageAmount: null,
  servingAmount: null,
  uniqueScans: 0,
  lastModifiedAt: null,
  verified: true,
  attribution: "USDA FoodData Central",
  sourceId: "172688",
  aliases: "chleb graham",
  servings: [new Serving({ name: ServingName.make("Kromka"), amount: 35 })],
};

const correctedSkyr = new PersonalProduct({
  id: PersonalProductId.make("8b0c3f0e-6f1a-4c55-9a43-5d1c2e1f0a11"),
  barcode: skyrBarcode,
  name: ProductName.make("Skyr naturalny"),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({ ...skyrFields, calories: 64 }),
  servings: [],
});

const skyrBowl = recipeOf({
  id: RecipeId.make("6f1c0c1e-2d3b-4f5a-9b6c-7d8e9f0a1b2c"),
  name: ProductName.make("Skyr z owocami"),
  ingredients: [
    new Ingredient({
      food: FoodReference.cases.CatalogProduct.make({ barcode: skyr.barcode }),
      name: skyr.name,
      brand: skyr.brand,
      amount: 300,
      serving: null,
      nutritionBasis: "g",
      nutritionValues: skyrValues,
    }),
  ],
  cookedWeight: 300,
  servingCount: 2,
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

const noEatenFoods: Partial<FoodEntryStoreApi> = {
  searchEaten: () => Effect.succeed({ count: 0, foods: [] }),
};

const noRecipes: Partial<RecipeStoreApi> = {
  search: () => Effect.succeed({ count: 0, recipes: [] }),
  findByIds: () => Effect.succeed([]),
};

const withStores = (stores: {
  readonly catalog?: Partial<CatalogStoreApi>;
  readonly personal?: Partial<PersonalProductStoreApi>;
  readonly servings?: Partial<ServingStoreApi>;
  readonly entries?: Partial<FoodEntryStoreApi>;
  readonly recipes?: Partial<RecipeStoreApi>;
}) =>
  ProductsService.layer.pipe(
    Layer.provide(Layer.mock(CatalogStore)(stores.catalog ?? {})),
    Layer.provide(Layer.mock(PersonalProductStore)({ ...noPersonalProducts, ...stores.personal })),
    Layer.provide(Layer.mock(ServingStore)({ ...noServings, ...stores.servings })),
    Layer.provide(Layer.mock(FoodEntryStore)({ ...noEatenFoods, ...stores.entries })),
    Layer.provide(Layer.mock(RecipeStore)({ ...noRecipes, ...stores.recipes })),
  );

const lastEatenAt = DateTime.makeZonedUnsafe("2026-12-05T19:30:00+01:00", {
  timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
});

const eatenSkyr = {
  food: ProductReference.cases.CatalogProduct.make({ barcode: skyr.barcode }),
  amount: 150,
  serving: new LoggedServing({ name: ServingName.make("Kubek"), count: 1 }),
  eatenAt: lastEatenAt,
};

describe("ProductsService.search", () => {
  it.effect("answers Personal Products first, then the Catalog with the User's Servings", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("skyr"));

      assert.strictEqual(found.query, "skyr");
      assert.deepStrictEqual(
        found.sections.map((section) => [section._tag, section.count]),
        [
          ["RecipesSection", 0],
          ["PersonalProductsSection", 1],
          ["EatenBeforeSection", 0],
          ["CatalogSection", 3],
        ],
      );
      assert.deepStrictEqual(
        found.sections
          .filter(FoodSearchSection.guards.CatalogSection)
          .flatMap(({ products: catalog }) =>
            catalog.map((product) => product.servings.map(({ name }) => name)),
          ),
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
      assert.strictEqual(found.sections[3]?.count, 1);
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
        [0, 0, 0, 0],
      );
    }).pipe(Effect.provide(withStores({}))),
  );

  it.effect("shows a food the User ate before once, with the Serving they last used", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("skyr"));

      assert.deepStrictEqual(
        found.sections.map((section) =>
          FoodSearchSection.match(section, {
            RecipesSection: ({ count, recipes }) => [count, recipes.map(({ name }) => name)],
            PersonalProductsSection: ({ count, products: personal }) => [
              count,
              personal.map(({ name }) => name),
            ],
            EatenBeforeSection: ({ count, foods }) => [
              count,
              foods.map(({ food, amount, serving }) => `${food.name} ${serving?.name} ${amount}`),
            ],
            CatalogSection: ({ count, products: catalog }) => [
              count,
              catalog.map(({ name }) => name),
            ],
          }),
        ),
        [
          [0, []],
          [0, []],
          [1, ["Skyr naturalny Kubek 150"]],
          [1, []],
        ],
      );
    }).pipe(
      Effect.provide(
        withStores({
          catalog: {
            search: () => Effect.succeed({ count: 2, products: [skyr] }),
            findByBarcodes: () => Effect.succeed([skyr]),
          },
          personal: { findByIds: () => Effect.succeed([]) },
          entries: {
            searchEaten: () => Effect.succeed({ count: 1, foods: [eatenSkyr] }),
          },
        }),
      ),
    ),
  );
});

describe("ProductsService.search over Recipes", () => {
  it.effect("answers the User's Recipes in their own section, first", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.search(alice, SearchQuery.make("skyr"));

      assert.deepStrictEqual(
        found.sections
          .filter(FoodSearchSection.guards.RecipesSection)
          .map(({ count, recipes }) => [
            count,
            recipes.map(({ name, servings }) => `${name} ${servings[0]?.amount}`),
          ]),
        [[1, ["Skyr z owocami 150"]]],
      );
      assert.strictEqual(found.sections[0]?._tag, "RecipesSection");
    }).pipe(
      Effect.provide(
        withStores({
          catalog: { search: () => Effect.succeed({ count: 0, products: [] }) },
          recipes: { search: () => Effect.succeed({ count: 1, recipes: [skyrBowl] }) },
        }),
      ),
    ),
  );
});

describe("ProductsService.findFood", () => {
  it.effect("finds a Recipe by its id and names one that is gone", () =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      const found = yield* products.findFood(
        alice,
        FoodReference.cases.Recipe.make({ id: skyrBowl.id }),
      );

      const gone = yield* Effect.flip(
        products.findFood(
          alice,
          FoodReference.cases.Recipe.make({
            id: RecipeId.make("00000000-0000-4000-8000-000000000000"),
          }),
        ),
      );

      assert.strictEqual(found.name, "Skyr z owocami");
      assert.strictEqual(gone._tag, "RecipeNotFoundError");
    }).pipe(
      Effect.provide(
        withStores({
          recipes: {
            findByIds: (_userId, ids) =>
              Effect.succeed(ids.includes(skyrBowl.id) ? [skyrBowl] : []),
          },
        }),
      ),
    ),
  );
});

describe("ProductsService.listRecent", () => {
  it.effect("lists the foods of the last 30 days and leaves out a deleted product", () =>
    Effect.gen(function* () {
      const asked: Array<string> = [];

      const products = yield* ProductsService.pipe(
        Effect.provide(
          withStores({
            catalog: { findByBarcodes: () => Effect.succeed([skyr]) },
            personal: { findByIds: () => Effect.succeed([]) },
            entries: {
              listEatenSince: (_userId, since, limit) =>
                Effect.sync(() => {
                  asked.push(`${DateTime.formatIso(since)} ${limit}`);

                  return [
                    eatenSkyr,
                    {
                      ...eatenSkyr,
                      food: ProductReference.cases.PersonalProduct.make({ id: correctedSkyr.id }),
                    },
                  ];
                }),
            },
          }),
        ),
      );

      const recent = yield* products.listRecent(alice);

      assert.deepStrictEqual(asked, ["1969-12-02T00:00:00.000Z 20"]);
      assert.deepStrictEqual(
        recent.map(({ food, amount, lastEatenAt }) => [
          food.name,
          amount,
          DateTime.formatIsoZoned(lastEatenAt),
        ]),
        [["Skyr naturalny", 150, "2026-12-05T19:30:00.000+01:00"]],
      );
    }),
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

  it.effect(
    "looks up a verified CatalogSlug directly without checking Personal Products or padding",
    () => {
      const asked: Array<ReadonlyArray<string>> = [];
      let checkedPersonal = false;

      return Effect.gen(function* () {
        const products = yield* ProductsService;

        const product = yield* products.findByBarcode(alice, grahamBread.barcode);

        assert.isFalse(checkedPersonal);
        assert.deepStrictEqual(asked, [["chleb-graham"]]);
        assert.isTrue(Product.guards.CatalogProduct(product));

        if (Product.guards.CatalogProduct(product)) {
          assert.isTrue(product.verified);
          assert.strictEqual(product.attribution, "USDA FoodData Central");
          assert.deepStrictEqual(
            product.servings.map(({ name, amount }) => [name, amount]),
            [["Kromka", 35]],
          );
        }
      }).pipe(
        Effect.provide(
          withStores({
            personal: {
              findFirstByBarcode: () =>
                Effect.sync(() => {
                  checkedPersonal = true;

                  return Option.none();
                }),
            },
            catalog: {
              findFirstByBarcode: (barcodes) =>
                Effect.sync(() => {
                  asked.push(barcodes);

                  return Option.some(grahamBread);
                }),
            },
          }),
        ),
      );
    },
  );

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
