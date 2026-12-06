import { Schema } from "effect";

import { CatalogProduct } from "./catalog-product.ts";
import type { Brand } from "./catalog-product.ts";
import { FoodReference, isSameFood } from "./food-reference.ts";
import { PersonalProduct } from "./personal-product.ts";
import { Recipe } from "./recipe.ts";

export const Food = Schema.Union([CatalogProduct, PersonalProduct, Recipe]).pipe(
  Schema.toTaggedUnion("_tag"),
);

export type Food = typeof Food.Type;

export const foodReferenceOf = (food: Food): FoodReference =>
  Food.match(food, {
    CatalogProduct: ({ barcode }) => FoodReference.cases.CatalogProduct.make({ barcode }),
    PersonalProduct: ({ id }) => FoodReference.cases.PersonalProduct.make({ id }),
    Recipe: ({ id }) => FoodReference.cases.Recipe.make({ id }),
  });

export const brandOf = (food: Food): Brand | null =>
  Food.match(food, {
    CatalogProduct: ({ brand }) => brand,
    PersonalProduct: ({ brand }) => brand,
    Recipe: () => null,
  });

export const isFoodOf = (food: Food, reference: FoodReference): boolean =>
  isSameFood(foodReferenceOf(food), reference);
