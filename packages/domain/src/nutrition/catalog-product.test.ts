import { assert, describe, it } from "@effect/vitest";
import { Exit, Schema } from "effect";

import {
  ATTRIBUTION,
  ATTRIBUTION_MAX_LENGTH,
  Attribution,
  Barcode,
  CatalogCode,
  CatalogProduct,
  CatalogSlug,
  isBarcode,
  ProductName,
} from "./catalog-product.ts";
import { FoodReference } from "./food-reference.ts";
import { NutritionValues } from "./nutrition-values.ts";
import { ProductNotFoundError } from "./nutrition.errors.ts";
import { ProductReference } from "./product.ts";

const decodeBarcode = Schema.decodeUnknownExit(Barcode);

const decodeSlug = Schema.decodeUnknownExit(CatalogSlug);

const decodeCode = Schema.decodeUnknownExit(CatalogCode);

const decodeAttribution = Schema.decodeUnknownExit(Attribution);

const encodeCatalogProduct = Schema.encodeUnknownExit(CatalogProduct);

const decodeCatalogProduct = Schema.decodeUnknownExit(CatalogProduct);

const sampleNutritionValues = new NutritionValues({
  calories: 143,
  protein: 12.6,
  carbohydrates: 0.7,
  fat: 9.5,
  sugars: 0.4,
  saturatedFat: 3.1,
  fibre: 0,
  salt: 0.35,
});

describe("CatalogCode", () => {
  it("accepts 8 to 14 digit Barcodes and lowercase CatalogSlugs", () => {
    const ean = Barcode.make("5900820000165");
    const slug = CatalogSlug.make("jajko-kurze");

    assert.isTrue(Exit.isSuccess(decodeBarcode("5900820000165")));
    assert.isTrue(Exit.isSuccess(decodeSlug("a")));
    assert.isTrue(Exit.isSuccess(decodeSlug("jajko-kurze")));
    assert.isTrue(Exit.isSuccess(decodeSlug(`a${"b".repeat(79)}`)));
    assert.isTrue(Exit.isSuccess(decodeCode("5900820000165")));
    assert.isTrue(Exit.isSuccess(decodeCode("jajko-kurze")));
    assert.isTrue(isBarcode(ean));
    assert.isFalse(isBarcode(slug));
  });

  it("rejects malformed Barcodes and CatalogSlugs", () => {
    for (const invalid of [
      "",
      "1234567",
      "123456789012345",
      "Jajko-Kurze",
      "1jajko",
      "-jajko",
      "jajko_kurze",
      "jajko kurze",
      `a${"b".repeat(80)}`,
    ]) {
      assert.isTrue(Exit.isFailure(decodeCode(invalid)), invalid);
    }
  });
});

describe("Attribution", () => {
  it("accepts Open Food Facts and verified source attributions", () => {
    assert.isTrue(Exit.isSuccess(decodeAttribution(ATTRIBUTION)));
    assert.isTrue(Exit.isSuccess(decodeAttribution("ANSES Ciqual 2025")));
    assert.isTrue(Exit.isSuccess(decodeAttribution("USDA FoodData Central")));
    assert.isTrue(Exit.isSuccess(decodeAttribution("a".repeat(ATTRIBUTION_MAX_LENGTH))));
  });

  it("rejects empty, untrimmed or overly long attributions", () => {
    for (const invalid of [
      "",
      "   ",
      " Open Food Facts",
      "Open Food Facts ",
      "a".repeat(ATTRIBUTION_MAX_LENGTH + 1),
    ]) {
      assert.isTrue(Exit.isFailure(decodeAttribution(invalid)), invalid);
    }
  });
});

describe("CatalogProduct and references", () => {
  it("supports verified slug products and Open Food Facts barcode products", () => {
    const verified = new CatalogProduct({
      barcode: CatalogSlug.make("jajko-kurze"),
      name: ProductName.make("Jajko kurze"),
      brand: null,
      nutritionBasis: "g",
      nutritionValues: sampleNutritionValues,
      servings: [],
      verified: true,
      attribution: "ANSES Ciqual 2025",
    });

    const off = new CatalogProduct({
      barcode: Barcode.make("5900820000165"),
      name: ProductName.make("Twaróg półtłusty"),
      brand: null,
      nutritionBasis: "g",
      nutritionValues: sampleNutritionValues,
      servings: [],
      verified: false,
      attribution: ATTRIBUTION,
    });

    assert.isTrue(verified.verified);
    assert.strictEqual(verified.attribution, "ANSES Ciqual 2025");
    assert.isFalse(off.verified);
    assert.strictEqual(off.attribution, ATTRIBUTION);

    const encoded = encodeCatalogProduct(verified);

    assert.isTrue(Exit.isSuccess(encoded));

    if (Exit.isSuccess(encoded)) {
      const decoded = decodeCatalogProduct(encoded.value);

      assert.isTrue(Exit.isSuccess(decoded));

      if (Exit.isSuccess(decoded)) {
        assert.deepStrictEqual(decoded.value, verified);
      }
    }

    const slugFoodRef = FoodReference.cases.CatalogProduct.make({
      barcode: CatalogSlug.make("jajko-kurze"),
    });

    const slugProductRef = ProductReference.cases.CatalogProduct.make({
      barcode: CatalogSlug.make("jajko-kurze"),
    });

    const notFound = new ProductNotFoundError({ barcode: CatalogSlug.make("jajko-kurze") });

    assert.strictEqual(slugFoodRef.barcode, "jajko-kurze");
    assert.strictEqual(slugProductRef.barcode, "jajko-kurze");
    assert.strictEqual(notFound.barcode, "jajko-kurze");
  });
});
