import { Schema } from "effect";

import { CatalogCode, CatalogProduct } from "./catalog-product.ts";
import { PersonalProduct, PersonalProductId } from "./personal-product.ts";

export const Product = Schema.Union([CatalogProduct, PersonalProduct]).pipe(
  Schema.toTaggedUnion("_tag"),
);

export type Product = typeof Product.Type;

export const ProductReference = Schema.TaggedUnion({
  CatalogProduct: { barcode: CatalogCode },
  PersonalProduct: { id: PersonalProductId },
});

export type ProductReference = typeof ProductReference.Type;

export const referenceOf = (product: Product): ProductReference =>
  Product.match(product, {
    CatalogProduct: ({ barcode }) => ProductReference.cases.CatalogProduct.make({ barcode }),
    PersonalProduct: ({ id }) => ProductReference.cases.PersonalProduct.make({ id }),
  });
