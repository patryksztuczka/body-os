import { Schema } from "effect";

import { Barcode } from "./catalog-product.ts";
import { PersonalProductId } from "./personal-product.ts";

export const FoodReference = Schema.TaggedUnion({
  CatalogProduct: { barcode: Barcode },
  PersonalProduct: { id: PersonalProductId },
});

export type FoodReference = typeof FoodReference.Type;
