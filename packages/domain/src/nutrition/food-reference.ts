import { Schema } from "effect";

import { CatalogCode } from "./catalog-product.ts";
import { PersonalProductId } from "./personal-product.ts";

export const RecipeId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("RecipeId"));

export type RecipeId = typeof RecipeId.Type;

export const FoodReference = Schema.TaggedUnion({
  CatalogProduct: { barcode: CatalogCode },
  PersonalProduct: { id: PersonalProductId },
  Recipe: { id: RecipeId },
});

export type FoodReference = typeof FoodReference.Type;

export const isSameFood = (left: FoodReference, right: FoodReference): boolean =>
  FoodReference.match(left, {
    CatalogProduct: ({ barcode }) =>
      FoodReference.guards.CatalogProduct(right) && right.barcode === barcode,
    PersonalProduct: ({ id }) => FoodReference.guards.PersonalProduct(right) && right.id === id,
    Recipe: ({ id }) => FoodReference.guards.Recipe(right) && right.id === id,
  });
