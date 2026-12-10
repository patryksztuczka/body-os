import { CatalogProduct } from "@body-os/domain/nutrition/catalog-product";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";

import type { CatalogProductRecord } from "./catalog.store.ts";

export const PACKAGE_SERVING_NAME = ServingName.make("Opakowanie");

export const OPEN_FOOD_FACTS_SERVING_NAME = ServingName.make("Porcja");

export const catalogServings = (
  packageAmount: number | null,
  servingAmount: number | null,
): ReadonlyArray<Serving> => [
  ...(servingAmount === null || servingAmount === packageAmount
    ? []
    : [new Serving({ name: OPEN_FOOD_FACTS_SERVING_NAME, amount: servingAmount })]),
  ...(packageAmount === null
    ? []
    : [new Serving({ name: PACKAGE_SERVING_NAME, amount: packageAmount })]),
];

export const toCatalogProduct = (
  record: CatalogProductRecord,
  userServings: ReadonlyArray<Serving>,
): CatalogProduct => {
  const baseServings =
    record.servings.length > 0
      ? record.servings
      : catalogServings(record.packageAmount, record.servingAmount);

  const overridden = new Set(userServings.map(({ name }) => name.toLowerCase()));

  return new CatalogProduct({
    barcode: record.barcode,
    name: record.name,
    brand: record.brand,
    nutritionBasis: record.nutritionBasis,
    nutritionValues: record.nutritionValues,
    servings: [
      ...baseServings.filter(({ name }) => !overridden.has(name.toLowerCase())),
      ...userServings,
    ],
    verified: record.verified,
    attribution: record.attribution,
  });
};
