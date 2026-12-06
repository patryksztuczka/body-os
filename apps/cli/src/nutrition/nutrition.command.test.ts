import { assert, describe, it } from "@effect/vitest";
import { Duration } from "effect";

import { formatImportReport } from "./nutrition.command.ts";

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
