import { Schema } from "effect";

import { CatalogProduct } from "./catalog-product.ts";
import { PersonalProduct } from "./personal-product.ts";
import { RecentFood } from "./recent-food.ts";
import { Recipe } from "./recipe.ts";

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

const SectionCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export class RecipesSection extends Schema.TaggedClass<
  RecipesSection,
  { readonly brand: unique symbol }
>()("RecipesSection", {
  count: SectionCount,
  recipes: Schema.Array(Recipe),
}) {}

export class PersonalProductsSection extends Schema.TaggedClass<
  PersonalProductsSection,
  { readonly brand: unique symbol }
>()("PersonalProductsSection", {
  count: SectionCount,
  products: Schema.Array(PersonalProduct),
}) {}

export class EatenBeforeSection extends Schema.TaggedClass<
  EatenBeforeSection,
  { readonly brand: unique symbol }
>()("EatenBeforeSection", {
  count: SectionCount,
  foods: Schema.Array(RecentFood),
}) {}

export class CatalogSection extends Schema.TaggedClass<
  CatalogSection,
  { readonly brand: unique symbol }
>()("CatalogSection", {
  count: SectionCount,
  products: Schema.Array(CatalogProduct),
}) {}

export const FoodSearchSection = Schema.Union([
  RecipesSection,
  PersonalProductsSection,
  EatenBeforeSection,
  CatalogSection,
]).pipe(Schema.toTaggedUnion("_tag"));

export type FoodSearchSection = typeof FoodSearchSection.Type;

export class FoodSearch extends Schema.Class<FoodSearch, { readonly brand: unique symbol }>(
  "FoodSearch",
)({
  query: SearchQuery,
  sections: Schema.Array(FoodSearchSection),
}) {}
