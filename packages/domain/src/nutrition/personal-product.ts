import { Schema } from "effect";

import { Barcode, Brand, ProductName } from "./catalog-product.ts";
import { NutritionBasis, NutritionValues } from "./nutrition-values.ts";
import { Serving } from "./serving.ts";

export const PersonalProductId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("PersonalProductId"),
);

export type PersonalProductId = typeof PersonalProductId.Type;

export class PersonalProduct extends Schema.TaggedClass<
  PersonalProduct,
  { readonly personalProduct: unique symbol }
>()("PersonalProduct", {
  id: PersonalProductId,
  barcode: Schema.NullOr(Barcode),
  name: ProductName,
  brand: Schema.NullOr(Brand),
  nutritionBasis: NutritionBasis,
  nutritionValues: NutritionValues,
  servings: Schema.Array(Serving),
}) {}

const hasDistinctNames = (servings: ReadonlyArray<Serving>) =>
  new Set(servings.map(({ name }) => name.toLowerCase())).size === servings.length;

export const PersonalProductDetails = Schema.Struct({
  name: ProductName,
  brand: Schema.optional(Schema.NullOr(Brand)),
  barcode: Schema.optional(Schema.NullOr(Barcode)),
  nutritionBasis: NutritionBasis,
  nutritionValues: NutritionValues,
});

export type PersonalProductDetails = typeof PersonalProductDetails.Type;

export const NewPersonalProduct = Schema.Struct({
  ...PersonalProductDetails.fields,
  servings: Schema.optional(
    Schema.Array(Serving).check(
      Schema.makeFilter(hasDistinctNames, { expected: "Servings with distinct names" }),
    ),
  ),
});

export type NewPersonalProduct = typeof NewPersonalProduct.Type;
