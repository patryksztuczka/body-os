import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Result } from "effect";

import { readOpenFoodFactsLine } from "./open-food-facts.ts";

const nutrient = (value: number | string, unit = "g", source = "packaging") => ({
  value,
  unit,
  source,
});

const skyr = {
  code: "5900820021474",
  product_name: "Skyr naturalny",
  product_name_en: "Skyr natural",
  product_name_pl: "Skyr jogurt typu islandzkiego naturalny",
  brands: "Piątnica, Grupa Piątnica",
  product_quantity: 150,
  product_quantity_unit: "g",
  serving_quantity: "75",
  serving_quantity_unit: "g",
  countries_tags: ["en:poland", "en:germany"],
  unique_scans_n: 412,
  last_modified_t: 1_764_000_000,
  nutrition: {
    aggregated_set: {
      per: "100g",
      preparation: "as_sold",
      nutrients: {
        "energy-kcal": nutrient(63, "kcal"),
        proteins: nutrient(12),
        carbohydrates: nutrient(3.5),
        sugars: nutrient(3.5),
        fat: nutrient(0),
        "saturated-fat": nutrient(0),
        fiber: nutrient(0.6, "g", "estimate"),
        salt: nutrient(0.13333333),
      },
    },
  },
};

type Json = string | number | boolean | null | ReadonlyArray<Json> | DumpProduct;

interface DumpProduct {
  readonly [field: string]: Json;
}

const line = (product: DumpProduct) => JSON.stringify(product);

const read = (product: DumpProduct) => readOpenFoodFactsLine(line(product));

const failureOf = <A, E>(result: Result.Result<A, E>) =>
  Result.match(result, { onSuccess: () => "loaded", onFailure: (failure) => failure });

const skipOf = (product: DumpProduct) => failureOf(read(product));

describe("readOpenFoodFactsLine", () => {
  it("reads a Polish product's Barcode, Polish name, first brand, values per 100 g and Servings", () => {
    const record = Result.getOrThrow(read(skyr));

    assert.strictEqual(record.barcode, "5900820021474");
    assert.strictEqual(record.name, "Skyr jogurt typu islandzkiego naturalny");
    assert.strictEqual(record.brand, "Piątnica");
    assert.strictEqual(record.nutritionBasis, "g");
    assert.deepStrictEqual(
      record.nutritionValues,
      new NutritionValues({
        calories: 63,
        protein: 12,
        carbohydrates: 3.5,
        fat: 0,
        sugars: 3.5,
        saturatedFat: 0,
        fibre: null,
        salt: 0.13,
      }),
    );
    assert.strictEqual(record.packageAmount, 150);
    assert.strictEqual(record.servingAmount, 75);
    assert.strictEqual(record.uniqueScans, 412);
    assert.strictEqual(
      record.lastModifiedAt === null ? null : DateTime.formatIso(record.lastModifiedAt),
      "2025-11-24T16:00:00.000Z",
    );
    assert.isFalse(record.verified);
    assert.strictEqual(record.attribution, "Open Food Facts");
    assert.isNull(record.sourceId);
    assert.strictEqual(record.aliases, "");
    assert.deepStrictEqual(record.servings, []);
  });

  it("falls back to the English name, then the original one", () => {
    const english = Result.getOrThrow(read({ ...skyr, product_name_pl: "" }));

    const original = Result.getOrThrow(
      read({ ...skyr, product_name_pl: "  ", product_name_en: null }),
    );

    assert.strictEqual(english.name, "Skyr natural");
    assert.strictEqual(original.name, "Skyr naturalny");
  });

  it("reads a drink per 100 ml and keeps only the Servings in millilitres", () => {
    const record = Result.getOrThrow(
      read({
        ...skyr,
        product_quantity: 330,
        product_quantity_unit: "ml",
        serving_quantity: 30,
        serving_quantity_unit: "g",
        nutrition: { aggregated_set: { ...skyr.nutrition.aggregated_set, per: "100ml" } },
      }),
    );

    assert.strictEqual(record.nutritionBasis, "ml");
    assert.strictEqual(record.packageAmount, 330);
    assert.isNull(record.servingAmount);
  });

  it("reads the older nutriments format, in millilitres when the package is", () => {
    const record = Result.getOrThrow(
      read({
        code: "5900512320359",
        product_name: "Kefir naturalny",
        product_quantity: "400",
        product_quantity_unit: "ml",
        countries_tags: ["en:poland"],
        nutriments: {
          "energy-kcal_100g": 51,
          proteins_100g: 3.4,
          carbohydrates_100g: "4.7",
          fat_100g: 2,
          salt_100g: "",
        },
      }),
    );

    assert.strictEqual(record.nutritionBasis, "ml");
    assert.strictEqual(record.nutritionValues.carbohydrates, 4.7);
    assert.isNull(record.nutritionValues.salt);
    assert.isNull(record.brand);
    assert.strictEqual(record.packageAmount, 400);
    assert.strictEqual(record.uniqueScans, 0);
    assert.isNull(record.lastModifiedAt);
  });

  it("drops a product not sold in Poland, even when Poland appears elsewhere in it", () => {
    assert.strictEqual(
      skipOf({ ...skyr, countries_tags: ["en:france"], origins_tags: ["en:poland"] }),
      "notSoldInPoland",
    );
    assert.strictEqual(skipOf({ ...skyr, countries_tags: ["en:iceland"] }), "notSoldInPoland");
  });

  it("skips a product without Calories in kcal per 100 g or 100 ml as sold", () => {
    const set = skyr.nutrition.aggregated_set;
    const { "energy-kcal": _, ...withoutKcal } = set.nutrients;

    assert.strictEqual(
      skipOf({ ...skyr, nutrition: { aggregated_set: { ...set, nutrients: withoutKcal } } }),
      "withoutCalories",
    );
    assert.strictEqual(
      skipOf({ ...skyr, nutrition: { aggregated_set: { ...set, per: "serving" } } }),
      "withoutCalories",
    );
    assert.strictEqual(
      skipOf({ ...skyr, nutrition: { aggregated_set: { ...set, preparation: "prepared" } } }),
      "withoutCalories",
    );
    assert.strictEqual(
      skipOf({
        ...skyr,
        nutrition: {
          aggregated_set: {
            ...set,
            nutrients: { ...set.nutrients, "energy-kcal": nutrient(63, "kcal", "estimate") },
          },
        },
      }),
      "withoutCalories",
    );
    assert.strictEqual(
      skipOf({
        ...skyr,
        nutrition: {
          aggregated_set: {
            ...set,
            nutrients: { ...set.nutrients, "energy-kcal": nutrient(2630, "kcal") },
          },
        },
      }),
      "withoutCalories",
    );
    assert.strictEqual(skipOf({ ...skyr, nutrition: null }), "withoutCalories");
  });

  it("skips a product missing a Macronutrient", () => {
    const set = skyr.nutrition.aggregated_set;
    const { fat: _, ...withoutFat } = set.nutrients;

    assert.strictEqual(
      skipOf({ ...skyr, nutrition: { aggregated_set: { ...set, nutrients: withoutFat } } }),
      "withoutMacronutrients",
    );
  });

  it("skips a product without a name and one whose code is not a Barcode", () => {
    assert.strictEqual(
      skipOf({ ...skyr, product_name_pl: "", product_name_en: "", product_name: "" }),
      "withoutName",
    );
    assert.strictEqual(skipOf({ ...skyr, code: "200123" }), "invalidBarcode");
    assert.strictEqual(skipOf({ ...skyr, code: "59008200214741234567" }), "invalidBarcode");
  });

  it("keeps a product whose unused fields are malformed and reports a broken line as unreadable", () => {
    const record = read({ ...skyr, product_quantity: "duże", unique_scans_n: "many", brands: 7 });

    assert.isNull(Result.getOrThrow(record).packageAmount);
    assert.strictEqual(Result.getOrThrow(record).uniqueScans, 0);
    assert.isNull(Result.getOrThrow(record).brand);
    assert.strictEqual(
      failureOf(readOpenFoodFactsLine(`{"code": "1", "countries_tags": ["en:poland"]`)),
      "unreadable",
    );
  });
});
