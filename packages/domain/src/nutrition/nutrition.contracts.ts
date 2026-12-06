import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Barcode } from "./catalog-product.ts";
import { FoodSearch, SearchLimit, SearchQuery } from "./food-search.ts";
import {
  BarcodeTakenError,
  NutritionValuesInconsistentError,
  PersonalProductNotFoundError,
  ProductNotFoundError,
} from "./nutrition.errors.ts";
import {
  NewPersonalProduct,
  PersonalProduct,
  PersonalProductDetails,
  PersonalProductId,
} from "./personal-product.ts";
import { Product, ProductReference } from "./product.ts";
import { Amount, ServingName } from "./serving.ts";

const PRODUCT_FIELDS =
  "A product is either a CatalogProduct (_tag 'CatalogProduct', from Open Food Facts, keyed by its Barcode, with the attribution 'Open Food Facts', which must be shown with it) or a PersonalProduct (_tag 'PersonalProduct', one the User added or corrected, keyed by its id, with a Barcode or null). Both have a name, a brand or null, a Nutrition Basis (g or ml: the values are per 100 g or per 100 ml), Nutrition Values (calories in kcal; protein, carbohydrates, fat, sugars, saturatedFat, fibre and salt in grams, the last four null when unknown) and Servings, each a name and an amount in g or ml. A CatalogProduct's Servings are 'Opakowanie' (the whole package) and 'Porcja' (the serving Open Food Facts gives) when known, then the ones the User added.";

const PRODUCT_REFERENCE =
  "A product is referenced as { _tag: 'CatalogProduct', barcode } or { _tag: 'PersonalProduct', id }. A CatalogProduct the User corrected stands for their PersonalProduct with the same Barcode.";

const NUTRITION_VALUES_INPUT =
  "nutritionBasis is g or ml, and nutritionValues are per 100 g or 100 ml: calories in kcal (never kJ), protein, carbohydrates and fat in grams, and sugars, saturatedFat, fibre and salt in grams or null when the label does not give them. The values must add up: protein, carbohydrates and fat at most 100 g together, sugars at most the carbohydrates, saturatedFat at most the fat, and calories within 15% (or 5 kcal) of 4 kcal per gram of protein and carbohydrates, 9 per gram of fat and 2 per gram of fibre; otherwise it fails with NutritionValuesInconsistentError, whose field names the value that does not fit (macronutrients, sugars, saturatedFat or calories), with what was given (actual) and what was expected.";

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

export const CreatePersonalProduct = defineContract("body_os.create_personal_product", {
  title: "Create a personal product",
  description:
    "Add a Personal Product for the signed-in User: a product missing from the Catalog, or a correction of a Catalog Product ('Popraw dane produktu'). Give a name (1 to 200 characters), optionally a brand (1 to 100 characters) and a Barcode, and optionally Servings, each a name (1 to 40 characters, distinct) and an amount in g or ml. " +
    NUTRITION_VALUES_INPUT +
    " To correct a Catalog Product, give its Barcode: from then on body_os.search_products and body_os.find_product_by_barcode return the Personal Product in its place, and the User's Favourite moves to it. Fails with BarcodeTakenError, naming the personalProductId that has it, when the User already has a Personal Product with that Barcode; update that one instead.",
  input: NewPersonalProduct,
  output: PersonalProduct,
  failure: Schema.Union([NutritionValuesInconsistentError, BarcodeTakenError]),
  http: { method: "POST", path: "/personal-products", status: 201 },
});

export const UpdatePersonalProduct = defineContract("body_os.update_personal_product", {
  title: "Update a personal product",
  description:
    "Replace the name, brand, Barcode and Nutrition Values of one of the signed-in User's Personal Products with the ones given; a brand or Barcode left out is removed. Its Servings stay; add more with body_os.add_serving. " +
    NUTRITION_VALUES_INPUT +
    " Food Entries already logged keep the values they were logged with. Fails with PersonalProductNotFoundError when the User has no Personal Product with that id, and BarcodeTakenError when another of their Personal Products has the Barcode.",
  input: Schema.Struct({ id: PersonalProductId, ...PersonalProductDetails.fields }),
  output: PersonalProduct,
  failure: Schema.Union([
    PersonalProductNotFoundError,
    NutritionValuesInconsistentError,
    BarcodeTakenError,
  ]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/personal-products/:id" },
});

export const DeletePersonalProduct = defineContract("body_os.delete_personal_product", {
  title: "Delete a personal product",
  description:
    "Delete one of the signed-in User's Personal Products for good, with its Servings and its Favourite. Food Entries already logged from it keep its name and values. A Catalog Product it corrected shows again in search and barcode lookup. Fails with PersonalProductNotFoundError when the User has no Personal Product with that id.",
  input: Schema.Struct({ id: PersonalProductId }),
  output: Schema.Void,
  failure: PersonalProductNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/personal-products/:id" },
});

export const AddServing = defineContract("body_os.add_serving", {
  title: "Add a serving",
  description:
    "Save a Serving of a product for the signed-in User, such as 'Łyżka' of 15 g, so it can be logged by count. Works on Catalog Products and Personal Products. " +
    PRODUCT_REFERENCE +
    " name is 1 to 40 characters and amount is in g or ml by the product's Nutrition Basis (above 0, at most 100000). A Serving with the same name, ignoring case, gets the new amount. Returns the product with its Servings. Fails with ProductNotFoundError or PersonalProductNotFoundError when the product does not exist.",
  input: Schema.Struct({ product: ProductReference, name: ServingName, amount: Amount }),
  output: Schema.Struct({ product: Product }),
  failure: Schema.Union([ProductNotFoundError, PersonalProductNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "POST", path: "/servings", status: 201 },
});

export const SetFavourite = defineContract("body_os.set_favourite", {
  title: "Star or unstar a favourite",
  description:
    "Star (favourite: true) or unstar (favourite: false) a Food for the signed-in User, to keep it one tap away in body_os.list_favourites. Starring twice or unstarring a Food that is not a Favourite changes nothing. " +
    PRODUCT_REFERENCE +
    " Fails with ProductNotFoundError or PersonalProductNotFoundError when starring a product that does not exist.",
  input: Schema.Struct({ food: ProductReference, favourite: Schema.Boolean }),
  output: Schema.Void,
  failure: Schema.Union([ProductNotFoundError, PersonalProductNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/favourites" },
});

export const ListFavourites = defineContract("body_os.list_favourites", {
  title: "List favourites",
  description:
    "List the signed-in User's Favourites, the most recently starred first. A Catalog Product that left the Catalog is left out. " +
    PRODUCT_FIELDS,
  input: Schema.Struct({}),
  output: Schema.Struct({ favourites: Schema.Array(Product) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/favourites" },
});

export const NutritionContracts = [
  SearchProducts,
  FindProductByBarcode,
  CreatePersonalProduct,
  UpdatePersonalProduct,
  DeletePersonalProduct,
  AddServing,
  SetFavourite,
  ListFavourites,
] as const;

export class NutritionHttpApi extends toHttpApiGroup("nutrition", NutritionContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/nutrition")
  .annotateMerge(OpenApi.annotations({ title: "Nutrition" })) {}

export const NutritionToolkit = toToolkit(NutritionContracts);
