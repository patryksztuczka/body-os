import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { FoodReference } from "@body-os/domain/nutrition/food";
import { referenceOf } from "@body-os/domain/nutrition/product";
import type { Product } from "@body-os/domain/nutrition/product";

export const foodKey = (food: FoodReference): string =>
  FoodReference.match(food, {
    CatalogProduct: ({ barcode }) => `catalog:${barcode}`,
    PersonalProduct: ({ id }) => `personal:${id}`,
  });

export const isFavourite = (favourites: ReadonlyArray<Product>, food: FoodReference): boolean =>
  favourites.some((product) => foodKey(referenceOf(product)) === foodKey(food));

export const barcodeOf = (food: FoodReference): Barcode | undefined =>
  FoodReference.match(food, {
    CatalogProduct: ({ barcode }) => barcode,
    PersonalProduct: () => undefined,
  });
