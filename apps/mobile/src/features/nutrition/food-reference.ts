import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { Food, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";

export const foodKey = (food: FoodReference): string =>
  FoodReference.match(food, {
    CatalogProduct: ({ barcode }) => `catalog:${barcode}`,
    PersonalProduct: ({ id }) => `personal:${id}`,
    Recipe: ({ id }) => `recipe:${id}`,
  });

export const isFavourite = (favourites: ReadonlyArray<Food>, food: FoodReference): boolean =>
  favourites.some((favourite) => foodKey(foodReferenceOf(favourite)) === foodKey(food));

export const barcodeOf = (food: FoodReference): CatalogCode | undefined =>
  FoodReference.match(food, {
    CatalogProduct: ({ barcode }) => barcode,
    PersonalProduct: () => undefined,
    Recipe: () => undefined,
  });

export const isVerifiedCatalogProduct = (food: Food): boolean =>
  Food.guards.CatalogProduct(food) && food.verified;
