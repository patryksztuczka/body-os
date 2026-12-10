import { parseVerifiedCatalogCsv } from "@body-os/core/nutrition";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import { Duration, Effect, FileSystem, Path, Result } from "effect";

import { formatImportReport, formatVerifiedImportReport } from "./nutrition.command.ts";

const VERIFIED_CSV = new URL("../../../../data/basic-products.csv", import.meta.url);

describe("formatImportReport", () => {
  it("counts products not sold in Poland apart from the skipped ones", () => {
    const lines = formatImportReport(
      "/data/openfoodfacts-products.jsonl.gz",
      {
        read: 297,
        skipped: {
          notSoldInPoland: 12,
          withoutCalories: 25,
          withoutMacronutrients: 1,
          withoutName: 0,
          invalidBarcode: 0,
          unreadable: 0,
        },
        loaded: 259,
        added: 3,
        changed: 2,
        removed: 1,
      },
      Duration.millis(1450),
    );

    assert.deepStrictEqual(lines, [
      "Read 297 products from /data/openfoodfacts-products.jsonl.gz in 1.4 s",
      "Not sold in Poland: 12",
      "Skipped: 26 (without Calories 25, without Macronutrients 1, without a name 0, invalid Barcode 0, unreadable 0)",
      "Catalog: 259 products, 3 added, 2 changed, 1 removed",
    ]);
  });
});

describe("formatVerifiedImportReport", () => {
  it("reports the verified catalog replacement counts and duration", () => {
    const lines = formatVerifiedImportReport(
      "data/basic-products.csv",
      { loaded: 243, added: 243, changed: 0, removed: 0 },
      Duration.millis(250),
    );

    assert.deepStrictEqual(lines, [
      "Loaded data/basic-products.csv in 0.3 s",
      "Catalog (verified): 243 products, 243 added, 0 changed, 0 removed",
    ]);
  });
});

describe("data/basic-products.csv", () => {
  layer(NodeServices.layer)((it) => {
    it.effect("parses and validates every row in the curated verified products CSV", () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const csvText = yield* fs.readFileString(yield* path.fromFileUrl(VERIFIED_CSV));
        const parsed = parseVerifiedCatalogCsv(csvText);

        assert.isTrue(Result.isSuccess(parsed));

        if (Result.isSuccess(parsed)) {
          assert.strictEqual(parsed.success.length, 243);
          assert.isTrue(parsed.success.every((record) => record.verified));
        }
      }),
    );
  });
});
