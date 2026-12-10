import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";

import { parseVerifiedCatalogCsv, VERIFIED_CATALOG_HEADERS } from "./verified-catalog.ts";

const HEADER = VERIFIED_CATALOG_HEADERS.join(",");

const chickenRow =
  'piers-z-kurczaka-surowa,"Pierś z kurczaka, surowa",filet z kurczaka;kurczak pierś,Mięso i drób,g,110,23.4,0.0,1.5,0.0,0.4,0.0,0.11,Filet:200;Porcja:150,ANSES Ciqual 2025,36017';

const dillRow =
  "koperek,Koper świeży,koperek,Warzywa,g,43,3.5,4.9,1.1,,0.1,2.1,0.15,Łyżka:5;Pęczek:20,USDA FoodData Central,172233";

const failureOf = (csv: string) =>
  Result.match(parseVerifiedCatalogCsv(csv), {
    onSuccess: () => null,
    onFailure: (error) => ({ line: error.line, slug: error.slug, reason: error.reason }),
  });

describe("parseVerifiedCatalogCsv", () => {
  it("parses quoted names, semicolon aliases, optional nutrients, servings and attribution", () => {
    const records = Result.getOrThrow(
      parseVerifiedCatalogCsv(`\uFEFF${HEADER}\r\n${chickenRow}\r\n${dillRow}\r\n`),
    );

    assert.lengthOf(records, 2);

    const [chicken, dill] = records;

    assert.strictEqual(chicken?.barcode, "piers-z-kurczaka-surowa");
    assert.strictEqual(chicken?.name, "Pierś z kurczaka, surowa");
    assert.isNull(chicken?.brand);
    assert.strictEqual(chicken?.nutritionBasis, "g");
    assert.deepStrictEqual(
      chicken?.nutritionValues,
      new NutritionValues({
        calories: 110,
        protein: 23.4,
        carbohydrates: 0,
        fat: 1.5,
        sugars: 0,
        saturatedFat: 0.4,
        fibre: 0,
        salt: 0.11,
      }),
    );
    assert.isTrue(chicken?.verified);
    assert.strictEqual(chicken?.attribution, "ANSES Ciqual 2025");
    assert.strictEqual(chicken?.sourceId, "36017");
    assert.strictEqual(chicken?.aliases, "filet z kurczaka kurczak pierś");
    assert.deepStrictEqual(chicken?.servings, [
      new Serving({ name: ServingName.make("Filet"), amount: 200 }),
      new Serving({ name: ServingName.make("Porcja"), amount: 150 }),
    ]);
    assert.isNull(chicken?.packageAmount);
    assert.isNull(chicken?.servingAmount);
    assert.strictEqual(chicken?.uniqueScans, 0);
    assert.isNull(chicken?.lastModifiedAt);

    assert.isNull(dill?.nutritionValues.sugars);
    assert.strictEqual(dill?.attribution, "USDA FoodData Central");
  });

  it("handles escaped quotes, empty aliases, empty servings and empty sourceId", () => {
    const csv = [
      HEADER,
      'ser-brie,"Ser ""Brie""",,Nabiał,g,334,20.8,0.5,27.7,0.5,17.4,0.0,1.6,,ANSES Ciqual 2025,',
    ].join("\n");

    const [record] = Result.getOrThrow(parseVerifiedCatalogCsv(csv));

    assert.strictEqual(record?.name, 'Ser "Brie"');
    assert.strictEqual(record?.aliases, "");
    assert.deepStrictEqual(record?.servings, []);
    assert.isNull(record?.sourceId);
  });

  it("returns an empty array for empty or header-only input", () => {
    assert.deepStrictEqual(Result.getOrThrow(parseVerifiedCatalogCsv("")), []);
    assert.deepStrictEqual(Result.getOrThrow(parseVerifiedCatalogCsv(`${HEADER}\n`)), []);
  });

  it("rejects a malformed header, wrong column count or unclosed quote with its line number", () => {
    assert.deepStrictEqual(failureOf("slug,name\n"), {
      line: 1,
      slug: "",
      reason: `header must be ${HEADER}`,
    });

    assert.deepStrictEqual(failureOf(`${HEADER}\njablko,Jabłko`), {
      line: 2,
      slug: "jablko",
      reason: "expected 16 columns, got 2",
    });

    assert.deepStrictEqual(failureOf(`${HEADER}\njablko,"Jabłko`), {
      line: 2,
      slug: "jablko",
      reason: "unclosed quote",
    });
  });

  it("rejects invalid slugs, duplicate slugs, inconsistent nutrition values and duplicate servings", () => {
    const numericSlug = `${HEADER}\n5900820021474,Skyr,,Nabiał,g,63,12,3.5,0,3.5,0,0,0.13,,ANSES Ciqual 2025,1`;
    assert.strictEqual(failureOf(numericSlug)?.line, 2);

    const duplicateSlug = `${HEADER}\n${dillRow}\n${dillRow}`;
    assert.deepStrictEqual(failureOf(duplicateSlug), {
      line: 3,
      slug: "koperek",
      reason: 'duplicate slug "koperek"',
    });

    const badCalories = `${HEADER}\njablko,Jabłko,,Owoce,g,500,0.2,11.6,0.2,10.6,0.1,1.4,0.0,,ANSES Ciqual 2025,13039`;
    const consistencyError = failureOf(badCalories);
    assert.strictEqual(consistencyError?.line, 2);
    assert.strictEqual(consistencyError?.slug, "jablko");
    assert.isTrue(consistencyError?.reason.includes("inconsistent calories"));

    const duplicateServing = `${HEADER}\njablko,Jabłko,,Owoce,g,54,0.2,11.6,0.2,10.6,0.1,1.4,0.0,Sztuka:180;sztuka:150,ANSES Ciqual 2025,13039`;
    assert.deepStrictEqual(failureOf(duplicateServing), {
      line: 2,
      slug: "jablko",
      reason: 'duplicate serving name "sztuka"',
    });
  });
});
