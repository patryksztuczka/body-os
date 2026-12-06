import { Schema } from "effect";

import { CatalogProduct } from "./catalog-product.ts";

export const SEARCH_QUERY_MAX_LENGTH = 100;

export const SEARCH_LIMIT_DEFAULT = 20;

export const SEARCH_LIMIT_MAX = 50;

export const SearchQuery = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(SEARCH_QUERY_MAX_LENGTH),
).pipe(Schema.brand("SearchQuery"));

export type SearchQuery = typeof SearchQuery.Type;

export const SearchLimit = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: SEARCH_LIMIT_MAX }),
);

export class CatalogSection extends Schema.TaggedClass<
  CatalogSection,
  { readonly brand: unique symbol }
>()("CatalogSection", {
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  products: Schema.Array(CatalogProduct),
}) {}

export class FoodSearch extends Schema.Class<FoodSearch, { readonly brand: unique symbol }>(
  "FoodSearch",
)({
  query: SearchQuery,
  sections: Schema.Array(CatalogSection),
}) {}
