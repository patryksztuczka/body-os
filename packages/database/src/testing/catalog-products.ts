import type { CatalogProductRecord } from "@body-os/core/nutrition";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { DateTime } from "effect";

export interface CatalogProductSeed {
  readonly barcode: string;
  readonly name: string;
  readonly brand?: string;
  readonly calories?: number;
  readonly uniqueScans?: number;
  readonly packageAmount?: number;
}

export const catalogProductRecord = (seed: CatalogProductSeed): CatalogProductRecord => ({
  barcode: Barcode.make(seed.barcode),
  name: ProductName.make(seed.name),
  brand: seed.brand === undefined ? null : Brand.make(seed.brand),
  nutritionBasis: "g",
  nutritionValues: new NutritionValues({
    calories: seed.calories ?? 100,
    protein: 10,
    carbohydrates: 4,
    fat: 2.5,
    sugars: 4,
    saturatedFat: 1.5,
    fibre: null,
    salt: 0.1,
  }),
  packageAmount: seed.packageAmount ?? 200,
  servingAmount: null,
  uniqueScans: seed.uniqueScans ?? 0,
  lastModifiedAt: DateTime.makeUnsafe("2026-11-01T12:00:00.000Z"),
});
