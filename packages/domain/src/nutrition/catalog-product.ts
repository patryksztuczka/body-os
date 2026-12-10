import { Schema } from "effect";

import { NutritionBasis, NutritionValues } from "./nutrition-values.ts";
import { Serving } from "./serving.ts";

export const PRODUCT_NAME_MAX_LENGTH = 200;

export const BRAND_MAX_LENGTH = 100;

export const ATTRIBUTION_MAX_LENGTH = 100;

export const ATTRIBUTION = "Open Food Facts";

export const Barcode = Schema.String.check(Schema.isPattern(/^\d{8,14}$/)).pipe(
  Schema.brand("Barcode"),
);

export type Barcode = typeof Barcode.Type;

export const isBarcode = Schema.is(Barcode);

export const CatalogSlug = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]{0,79}$/)).pipe(
  Schema.brand("CatalogSlug"),
);

export type CatalogSlug = typeof CatalogSlug.Type;

export const CatalogCode = Schema.Union([Barcode, CatalogSlug]);

export type CatalogCode = typeof CatalogCode.Type;

export const ProductName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(PRODUCT_NAME_MAX_LENGTH),
).pipe(Schema.brand("ProductName"));

export type ProductName = typeof ProductName.Type;

export const Brand = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(BRAND_MAX_LENGTH),
).pipe(Schema.brand("Brand"));

export type Brand = typeof Brand.Type;

export const Attribution = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(ATTRIBUTION_MAX_LENGTH),
);

export type Attribution = typeof Attribution.Type;

export class CatalogProduct extends Schema.TaggedClass<
  CatalogProduct,
  { readonly catalogProduct: unique symbol }
>()("CatalogProduct", {
  barcode: CatalogCode,
  name: ProductName,
  brand: Schema.NullOr(Brand),
  nutritionBasis: NutritionBasis,
  nutritionValues: NutritionValues,
  servings: Schema.Array(Serving),
  verified: Schema.Boolean,
  attribution: Attribution,
}) {}
