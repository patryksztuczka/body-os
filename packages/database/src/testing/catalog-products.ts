import type { CatalogProductRecord } from "@body-os/core/nutrition";
import {
  ATTRIBUTION,
  Brand,
  CatalogSlug,
  isBarcode,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { DateTime } from "effect";

export interface CatalogProductSeed {
  readonly barcode: string;
  readonly name: string;
  readonly brand?: string | null;
  readonly calories?: number;
  readonly uniqueScans?: number;
  readonly packageAmount?: number | null;
  readonly servingAmount?: number | null;
  readonly verified?: boolean;
  readonly attribution?: string;
  readonly sourceId?: string | null;
  readonly aliases?: string;
  readonly servings?: ReadonlyArray<Serving>;
}

export const catalogProductRecord = (seed: CatalogProductSeed): CatalogProductRecord => ({
  barcode: isBarcode(seed.barcode) ? seed.barcode : CatalogSlug.make(seed.barcode),
  name: ProductName.make(seed.name),
  brand: seed.brand === undefined || seed.brand === null ? null : Brand.make(seed.brand),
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
  packageAmount:
    seed.packageAmount === undefined ? (seed.verified ? null : 200) : seed.packageAmount,
  servingAmount: seed.servingAmount ?? null,
  uniqueScans: seed.uniqueScans ?? 0,
  lastModifiedAt: seed.verified ? null : DateTime.makeUnsafe("2026-11-01T12:00:00.000Z"),
  verified: seed.verified ?? false,
  attribution: seed.attribution ?? ATTRIBUTION,
  sourceId: seed.sourceId ?? null,
  aliases: seed.aliases ?? "",
  servings: seed.servings ?? [],
});
