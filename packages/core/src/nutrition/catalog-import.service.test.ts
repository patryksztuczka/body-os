import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";

import { CatalogImportService } from "./catalog-import.service.ts";
import { CatalogImportStore } from "./catalog-import.store.ts";
import type { CatalogProductRecord } from "./catalog.store.ts";
import { VERIFIED_CATALOG_HEADERS } from "./verified-catalog.ts";

const loaded: Array<CatalogProductRecord> = [];

const loadedVerified: Array<CatalogProductRecord> = [];

const CollectingStore = Layer.mock(CatalogImportStore)({
  replace: (products) =>
    Stream.runCollect(products).pipe(
      Effect.map((collected) => {
        loaded.push(...collected);

        return { loaded: collected.length, added: collected.length, changed: 0, removed: 0 };
      }),
    ),
  replaceVerified: (products) =>
    Effect.sync(() => {
      loadedVerified.push(...products);

      return { loaded: products.length, added: products.length, changed: 0, removed: 0 };
    }),
});

const product = (code: string, countries: ReadonlyArray<string>, kcal?: number) =>
  JSON.stringify({
    code,
    product_name: `Produkt ${code}`,
    countries_tags: countries,
    nutriments: {
      ...(kcal === undefined ? undefined : { "energy-kcal_100g": kcal }),
      proteins_100g: 1,
      carbohydrates_100g: 2,
      fat_100g: 3,
    },
  });

const VERIFIED_HEADER = VERIFIED_CATALOG_HEADERS.join(",");

describe("CatalogImportService", () => {
  it.effect("loads the Polish products with Calories and counts every other line by reason", () =>
    Effect.gen(function* () {
      loaded.length = 0;
      const catalogImport = yield* CatalogImportService;

      const report = yield* catalogImport.importOpenFoodFacts(
        Stream.make(
          product("5900000000001", ["en:poland"], 100),
          product("5900000000002", ["en:poland", "en:czech-republic"], 200),
          product("3000000000003", ["en:france"], 300),
          product("5900000000004", ["en:poland"]),
          "",
          '{"code": "5900000000005", "countries_tags": ["en:poland"]',
        ),
      );

      assert.deepStrictEqual(
        loaded.map((record) => record.barcode),
        ["5900000000001", "5900000000002"],
      );
      assert.deepStrictEqual(report, {
        read: 5,
        loaded: 2,
        added: 2,
        changed: 0,
        removed: 0,
        skipped: {
          notSoldInPoland: 1,
          withoutCalories: 1,
          withoutMacronutrients: 0,
          withoutName: 0,
          invalidBarcode: 0,
          unreadable: 1,
        },
      });
    }).pipe(Effect.provide(CatalogImportService.layer.pipe(Layer.provide(CollectingStore)))),
  );

  it.effect("imports verified catalog rows and refuses empty or invalid CSV", () =>
    Effect.gen(function* () {
      loadedVerified.length = 0;
      const catalogImport = yield* CatalogImportService;

      const report = yield* catalogImport.importVerifiedCatalog(
        [
          VERIFIED_HEADER,
          'piers-z-kurczaka-surowa,"Pierś z kurczaka, surowa",filet z kurczaka,Mięso i drób,g,110,23.4,0.0,1.5,0.0,0.4,0.0,0.11,Filet:200,ANSES Ciqual 2025,36017',
        ].join("\n"),
      );

      const empty = yield* Effect.flip(catalogImport.importVerifiedCatalog(`${VERIFIED_HEADER}\n`));

      const invalid = yield* Effect.flip(
        catalogImport.importVerifiedCatalog(
          [
            VERIFIED_HEADER,
            "jablko,Jabłko,,Owoce,g,900,0.2,11.6,0.2,10.6,0.1,1.4,0.0,,ANSES Ciqual 2025,13039",
          ].join("\n"),
        ),
      );

      assert.deepStrictEqual(
        loadedVerified.map((record) => record.barcode),
        ["piers-z-kurczaka-surowa"],
      );
      assert.deepStrictEqual(report, { loaded: 1, added: 1, changed: 0, removed: 0 });
      assert.strictEqual(empty._tag, "CatalogDumpEmptyError");
      assert.strictEqual(invalid._tag, "VerifiedCatalogInvalidRowError");
    }).pipe(Effect.provide(CatalogImportService.layer.pipe(Layer.provide(CollectingStore)))),
  );
});
