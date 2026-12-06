import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Barcode } from "./catalog-product.ts";
import { FoodSearch, SearchLimit, SearchQuery } from "./food-search.ts";
import { ProductNotFoundError } from "./nutrition.errors.ts";
import { Product } from "./product.ts";

const PRODUCT_FIELDS =
  "A product is either a CatalogProduct (_tag 'CatalogProduct', from Open Food Facts, keyed by its Barcode, with the attribution 'Open Food Facts', which must be shown with it) or a PersonalProduct (_tag 'PersonalProduct', one the User added or corrected, keyed by its id, with a Barcode or null). Both have a name, a brand or null, a Nutrition Basis (g or ml: the values are per 100 g or per 100 ml), Nutrition Values (calories in kcal; protein, carbohydrates, fat, sugars, saturatedFat, fibre and salt in grams, the last four null when unknown) and Servings, each a name and an amount in g or ml. A CatalogProduct's Servings are 'Opakowanie' (the whole package) and 'Porcja' (the serving Open Food Facts gives) when known, then the ones the User added.";

export const SearchProducts = defineContract("body_os.search_products", {
  title: "Search products",
  description:
    "Search the Catalog, Nutrition's copy of the products Open Food Facts lists as sold in Poland, by name and brand. Every word of the query must match the start of a word in the name or the brand; case and Polish diacritics are ignored, so 'twarog' finds 'Twaróg' and 'sky' finds 'Skyr'. When no product matches, the search forgives a typo in each word. The search covers the signed-in User's Personal Products too. The answer has one section per source, in the order to show them: the PersonalProductsSection ('Twoje produkty'), then the CatalogSection. Each section has the number of matching products (count) and the products that match whole words first, then by name for Personal Products and the most popular for the Catalog, at most limit of them (1 to 50, 20 by default). A Catalog Product the User corrected is left out of the CatalogSection; their Personal Product with its Barcode stands for it. " +
    PRODUCT_FIELDS,
  input: Schema.Struct({ query: SearchQuery, limit: Schema.optional(SearchLimit) }),
  output: FoodSearch,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/products" },
});

export const FindProductByBarcode = defineContract("body_os.find_product_by_barcode", {
  title: "Find a product by its barcode",
  description:
    "Return the product with the given Barcode, the 8 to 14 digits printed under the bars (EAN-13, EAN-8, UPC-A or UPC-E): the signed-in User's Personal Product with that Barcode first, then the Catalog Product. A 12-digit UPC-A also finds the product stored with a leading zero. Fails with ProductNotFoundError when no product has that Barcode. " +
    PRODUCT_FIELDS,
  input: Schema.Struct({ barcode: Barcode }),
  output: Schema.Struct({ product: Product }),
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
