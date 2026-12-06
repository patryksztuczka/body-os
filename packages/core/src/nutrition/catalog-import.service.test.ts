import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";

import { CatalogImportService } from "./catalog-import.service.ts";
import { CatalogImportStore } from "./catalog-import.store.ts";
import type { CatalogProductRecord } from "./catalog.store.ts";

const loaded: Array<CatalogProductRecord> = [];

const CollectingStore = Layer.mock(CatalogImportStore)({
  replace: (products) =>
    Stream.runCollect(products).pipe(
      Effect.map((collected) => {
        loaded.push(...collected);

        return { loaded: collected.length, added: collected.length, changed: 0, removed: 0 };
      }),
    ),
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

describe("CatalogImportService", () => {
  it.effect("loads the Polish products with Calories and counts every other line by reason", () =>
    Effect.gen(function* () {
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
});
