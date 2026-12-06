import { CatalogImportStore, CatalogStore } from "@body-os/core/nutrition";
import type { WordMatching } from "@body-os/core/nutrition";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Option, Stream } from "effect";

import { CatalogImportRepository } from "./catalog-import.repository.ts";
import { CatalogProductRepository } from "./catalog-product.repository.ts";
import { catalogProductRecord } from "./testing/catalog-products.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const CatalogOnPostgres = Layer.mergeAll(
  CatalogProductRepository.layer,
  CatalogImportRepository.layer,
).pipe(Layer.provideMerge(PgTestLayer));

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

const search = (words: readonly [string, ...Array<string>], matching: WordMatching, limit = 20) =>
  Effect.gen(function* () {
    const store = yield* CatalogStore;
    const { count, products } = yield* store.search(words, matching, limit);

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
  });
});
