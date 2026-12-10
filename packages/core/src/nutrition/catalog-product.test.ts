import {
  ATTRIBUTION,
  Barcode,
  CatalogSlug,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, it } from "@effect/vitest";

import { catalogServings, toCatalogProduct } from "./catalog-product.ts";
import type { CatalogProductRecord } from "./catalog.store.ts";

const values = new NutritionValues({
  calories: 140,
  protein: 12.8,
  carbohydrates: 0.1,
  fat: 9.8,
  sugars: 0.1,
  saturatedFat: 2.6,
  fibre: 0,
  salt: 0.31,
});

const baseRecord: CatalogProductRecord = {
  barcode: Barcode.make("5900820021474"),
  name: ProductName.make("Skyr naturalny"),
  brand: null,
  nutritionBasis: "g",
  nutritionValues: values,
  packageAmount: 150,
  servingAmount: 75,
  uniqueScans: 10,
  lastModifiedAt: null,
  verified: false,
  attribution: ATTRIBUTION,
  sourceId: null,
  aliases: "",
  servings: [],
};

describe("catalogServings", () => {
  it("offers the Open Food Facts serving first, so a product opens on one portion, then the package", () => {
    assert.deepStrictEqual(
      catalogServings(700, 30).map(({ name, amount }) => [name, amount]),
      [
        ["Porcja", 30],
        ["Opakowanie", 700],
      ],
    );
  });

  it("offers the package once when the serving is the whole package", () => {
    assert.deepStrictEqual(
      catalogServings(150, 150).map(({ name }) => name),
      ["Opakowanie"],
    );
  });

  it("offers only what Open Food Facts knows", () => {
    assert.deepStrictEqual(
      catalogServings(null, 25).map(({ name }) => name),
      ["Porcja"],
    );
    assert.deepStrictEqual(catalogServings(null, null), []);
  });
});

describe("toCatalogProduct", () => {
  it("keeps verified flag, attribution and curated servings for a verified product", () => {
    const verifiedRecord: CatalogProductRecord = {
      ...baseRecord,
      barcode: CatalogSlug.make("jajko-kurze-surowe"),
      name: ProductName.make("Jajko kurze, surowe"),
      packageAmount: null,
      servingAmount: null,
      verified: true,
      attribution: "ANSES Ciqual 2025",
      sourceId: "22000",
      aliases: "jajo jajka",
      servings: [
        new Serving({ name: ServingName.make("Sztuka (M)"), amount: 55 }),
        new Serving({ name: ServingName.make("Sztuka (L)"), amount: 65 }),
      ],
    };

    const product = toCatalogProduct(verifiedRecord, [
      new Serving({ name: ServingName.make("sztuka (m)"), amount: 58 }),
      new Serving({ name: ServingName.make("Omlet"), amount: 180 }),
    ]);

    assert.isTrue(product.verified);
    assert.strictEqual(product.attribution, "ANSES Ciqual 2025");
    assert.deepStrictEqual(
      product.servings.map(({ name, amount }) => [name, amount]),
      [
        ["Sztuka (L)", 65],
        ["sztuka (m)", 58],
        ["Omlet", 180],
      ],
    );
  });

  it("falls back to Open Food Facts package and serving amounts and lets a User override one by name", () => {
    const product = toCatalogProduct(baseRecord, [
      new Serving({ name: ServingName.make("porcja"), amount: 100 }),
    ]);

    assert.isFalse(product.verified);
    assert.strictEqual(product.attribution, ATTRIBUTION);
    assert.deepStrictEqual(
      product.servings.map(({ name, amount }) => [name, amount]),
      [
        ["Opakowanie", 150],
        ["porcja", 100],
      ],
    );
  });
});
