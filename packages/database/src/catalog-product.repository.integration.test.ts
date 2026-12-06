import { CatalogImportStore, CatalogStore, PersonalProductStore } from "@body-os/core/nutrition";
import type { WordMatching } from "@body-os/core/nutrition";
import { UserId } from "@body-os/domain/identity/user";
import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Stream } from "effect";

import { CatalogImportRepository } from "./catalog-import.repository.ts";
import { CatalogProductRepository } from "./catalog-product.repository.ts";
import { PersonalProductRepository } from "./personal-product.repository.ts";
import { catalogProductRecord } from "./testing/catalog-products.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const CatalogOnPostgres = Layer.mergeAll(
  CatalogProductRepository.layer,
  CatalogImportRepository.layer,
  PersonalProductRepository.layer,
).pipe(Layer.provideMerge(PgTestLayer));

const anyone = UserId.make("user-without-personal-products");

const catalog = [
  { barcode: "5900820000165", name: "Twaróg półtłusty", brand: "Piątnica", uniqueScans: 41 },
  { barcode: "5900820000172", name: "Twaróg chudy", brand: "Piątnica", uniqueScans: 11 },
  { barcode: "5900820021474", name: "Skyr naturalny", brand: "Piątnica", uniqueScans: 87 },
  { barcode: "5900820021481", name: "Skyr waniliowy", brand: "Piątnica", uniqueScans: 50 },
  { barcode: "5900512320359", name: "Mleko UHT 3,2%", brand: "Łaciate", uniqueScans: 25 },
  { barcode: "5900512320366", name: "Masło ekstra", brand: "Mlekovita", uniqueScans: 90 },
  { barcode: "5900512320373", name: "Ser deserowy", brand: "Mlekpol", uniqueScans: 30 },
  { barcode: "0012345678905", name: "Peanut butter", brand: "Sun", uniqueScans: 5 },
];

const seedCatalog = Effect.gen(function* () {
  const store = yield* CatalogImportStore;

  yield* store.replace(Stream.fromIterable(catalog.map(catalogProductRecord)));
});

const search = (
  words: readonly [string, ...Array<string>],
  matching: WordMatching,
  limit = 20,
  userId = anyone,
) =>
  Effect.gen(function* () {
    const store = yield* CatalogStore;
    const { count, products } = yield* store.search(userId, words, matching, limit);

    return { count, names: products.map(({ name }) => name) };
  });

describe("CatalogStore on Postgres", () => {
  layer(CatalogOnPostgres)((it) => {
    it.effect("finds a product from a word without Polish diacritics", () =>
      Effect.gen(function* () {
        yield* seedCatalog;

        assert.deepStrictEqual(yield* search(["twarog"], "prefix"), {
          count: 2,
          names: ["Twaróg półtłusty", "Twaróg chudy"],
        });
        assert.deepStrictEqual(yield* search(["twaróg", "piatnica"], "prefix", 1), {
          count: 2,
          names: ["Twaróg półtłusty"],
        });
      }),
    );

    it.effect("matches the start of a word, most popular first", () =>
      Effect.gen(function* () {
        yield* seedCatalog;

        assert.deepStrictEqual(yield* search(["sky"], "prefix"), {
          count: 2,
          names: ["Skyr naturalny", "Skyr waniliowy"],
        });
        assert.deepStrictEqual((yield* search(["ser"], "prefix")).names, ["Ser deserowy"]);
        assert.deepStrictEqual((yield* search(["laciate"], "prefix")).names, ["Mleko UHT 3,2%"]);
      }),
    );

    it.effect("puts products that match a whole word before more popular prefixes", () =>
      Effect.gen(function* () {
        yield* seedCatalog;

        assert.deepStrictEqual((yield* search(["mlek"], "prefix")).names, [
          "Masło ekstra",
          "Ser deserowy",
          "Mleko UHT 3,2%",
        ]);
        assert.deepStrictEqual((yield* search(["mleko"], "prefix")).names, [
          "Mleko UHT 3,2%",
          "Masło ekstra",
        ]);
      }),
    );

    it.effect("finds products despite a typo in each word, the closest first", () =>
      Effect.gen(function* () {
        yield* seedCatalog;

        assert.deepStrictEqual(yield* search(["skry"], "prefix"), { count: 0, names: [] });
        assert.deepStrictEqual((yield* search(["skry"], "similar")).names.slice(0, 2), [
          "Skyr naturalny",
          "Skyr waniliowy",
        ]);
        assert.deepStrictEqual((yield* search(["twarg", "piatnca"], "similar")).names, [
          "Twaróg półtłusty",
          "Twaróg chudy",
        ]);
        assert.deepStrictEqual((yield* search(["mlko"], "similar")).names[0], "Mleko UHT 3,2%");
      }),
    );

    it.effect("finds the first product among the barcode candidates", () =>
      Effect.gen(function* () {
        yield* seedCatalog;
        const store = yield* CatalogStore;

        const found = yield* store.findFirstByBarcode([
          Barcode.make("012345678905"),
          Barcode.make("0012345678905"),
        ]);

        const missing = yield* store.findFirstByBarcode([Barcode.make("5900000000000")]);

        assert.deepStrictEqual(
          Option.map(found, ({ name, brand }) => `${name} (${brand ?? ""})`),
          Option.some("Peanut butter (Sun)"),
        );
        assert.isTrue(Option.isNone(missing));
      }),
    );

    it.effect("finds every product among the barcodes, skipping the missing ones", () =>
      Effect.gen(function* () {
        yield* seedCatalog;
        const store = yield* CatalogStore;

        const found = yield* store.findByBarcodes([
          Barcode.make("5900820021481"),
          Barcode.make("5900000000000"),
          Barcode.make("5900820021474"),
        ]);

        assert.deepStrictEqual(found.map(({ name }) => name).toSorted(), [
          "Skyr naturalny",
          "Skyr waniliowy",
        ]);
      }),
    );

    it.effect("reads back the Nutrition Values it was given, without float noise", () =>
      Effect.gen(function* () {
        yield* seedCatalog;
        const store = yield* CatalogStore;

        const found = yield* store
          .findFirstByBarcode([Barcode.make("5900820000165")])
          .pipe(Effect.flatMap(Effect.fromOption));

        assert.deepStrictEqual(
          [found.nutritionValues.salt, found.nutritionValues.carbohydrates, found.packageAmount],
          [0.1, 4, 200],
        );
      }),
    );

    it.effect("hides from a User the products they replaced with a Personal Product", () =>
      Effect.gen(function* () {
        yield* seedCatalog;
        const userId = yield* insertUser("user-corrects-skyr");
        const personal = yield* PersonalProductStore;

        yield* personal.insert(
          {
            userId,
            barcode: Barcode.make("5900820021474"),
            name: ProductName.make("Skyr naturalny (poprawiony)"),
            brand: null,
            nutritionBasis: "g",
            nutritionValues: new NutritionValues({
              calories: 64,
              protein: 12,
              carbohydrates: 3.8,
              fat: 0,
              sugars: null,
              saturatedFat: null,
              fibre: null,
              salt: null,
            }),
            savedAt: DateTime.makeUnsafe("2026-12-01T12:00:00.000Z"),
          },
          [],
        );

        assert.deepStrictEqual(yield* search(["sky"], "prefix", 20, userId), {
          count: 1,
          names: ["Skyr waniliowy"],
        });
        assert.deepStrictEqual((yield* search(["skyr"], "similar", 20, userId)).names, [
          "Skyr waniliowy",
        ]);
        assert.strictEqual((yield* search(["sky"], "prefix")).count, 2);
      }),
    );
  });
});
