import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Barcode, CatalogProduct } from "./catalog-product.ts";
import { FoodSearch, SearchLimit, SearchQuery } from "./food-search.ts";
import { ProductNotFoundError } from "./nutrition.errors.ts";

export const SearchProducts = defineContract("body_os.search_products", {
  title: "Search products",
  description:
    "Search the Catalog, Nutrition's copy of the products Open Food Facts lists as sold in Poland, by name and brand. Every word of the query must match the start of a word in the name or the brand; case and Polish diacritics are ignored, so 'twarog' finds 'Twaróg' and 'sky' finds 'Skyr'. When no product matches, the search forgives a typo in each word. The answer has one section per source, in the order to show them; today that is the CatalogSection, with the number of matching products (count) and the products that match whole words first, then the most popular, at most limit of them (1 to 50, 20 by default). Each product has its Barcode, name, brand, Nutrition Basis (g or ml: its values are per 100 g or per 100 ml), Nutrition Values (calories in kcal; protein, carbohydrates, fat, sugars, saturatedFat, fibre and salt in grams, the last four null when unknown), its Servings (such as 'Opakowanie', the whole package, and 'Porcja', the serving Open Food Facts gives, each with its amount in g or ml) and the attribution 'Open Food Facts', which must be shown with it.",
  input: Schema.Struct({ query: SearchQuery, limit: Schema.optional(SearchLimit) }),
  output: FoodSearch,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/products" },
});

export const FindProductByBarcode = defineContract("body_os.find_product_by_barcode", {
  title: "Find a product by its barcode",
  description:
    "Return the product with the given Barcode, the 8 to 14 digits printed under the bars (EAN-13, EAN-8, UPC-A or UPC-E). A 12-digit UPC-A also finds the product Open Food Facts stores with a leading zero. The product has the same fields as in body_os.search_products, including the attribution 'Open Food Facts'. Fails with ProductNotFoundError when no product has that Barcode.",
  input: Schema.Struct({ barcode: Barcode }),
  output: Schema.Struct({ product: CatalogProduct }),
  failure: ProductNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/products/:barcode" },
});

export const NutritionContracts = [SearchProducts, FindProductByBarcode] as const;

export class NutritionHttpApi extends toHttpApiGroup("nutrition", NutritionContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/nutrition")
  .annotateMerge(OpenApi.annotations({ title: "Nutrition" })) {}

export const NutritionToolkit = toToolkit(NutritionContracts);
