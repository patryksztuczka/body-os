import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import { CatalogCode } from "./catalog-product.ts";
import { DayClosure, FoodDay, FoodDaySummary } from "./food-day.ts";
import { EatenAt, FoodEntry, FoodEntryChanges, FoodEntryId, NewFoodEntries } from "./food-entry.ts";
import { FoodReference, RecipeId } from "./food-reference.ts";
import { FoodSearch, SearchLimit, SearchQuery } from "./food-search.ts";
import { Food } from "./food.ts";
import { Meal } from "./meal.ts";
import { NewNutritionGoal, NutritionGoal } from "./nutrition-goal.ts";
import {
  BarcodeTakenError,
  CookedWeightTooLowError,
  EatenAtOutsideDayError,
  FoodDayClosedError,
  FoodDayEmptyError,
  FoodDayRangeInvalidError,
  FoodEntryNotFoundError,
  MealNotFoundError,
  NutritionValuesInconsistentError,
  PersonalProductNotFoundError,
  ProductNotFoundError,
  RecipeNotFoundError,
} from "./nutrition.errors.ts";
import {
  NewPersonalProduct,
  PersonalProduct,
  PersonalProductDetails,
  PersonalProductId,
} from "./personal-product.ts";
import { Product, ProductReference } from "./product.ts";
import { RecentFood, RecentFoodsLimit } from "./recent-food.ts";
import { CookedWeight, Recipe, RecipeDetails, RecipeServingCount } from "./recipe.ts";
import { Amount, ServingName } from "./serving.ts";

const PRODUCT_FIELDS =
  "A product is either a CatalogProduct (_tag 'CatalogProduct') or a PersonalProduct (_tag 'PersonalProduct', one the User added or corrected, keyed by its id, with a numeric Barcode or null). A CatalogProduct is either a verified basic product (verified: true, keyed by a slug code such as 'jajko-kurze', with source attribution such as 'ANSES Ciqual 2025' or 'USDA FoodData Central') or an Open Food Facts product (verified: false, keyed by its numeric Barcode, with attribution 'Open Food Facts'); attribution must be shown with it. Both have a name, a brand or null, a Nutrition Basis (g or ml: the values are per 100 g or per 100 ml), Nutrition Values (calories in kcal; protein, carbohydrates, fat, sugars, saturatedFat, fibre and salt in grams, the last four null when unknown) and Servings, each a name and an amount in g or ml. A CatalogProduct's Servings are its catalog servings (household servings for verified products, or 'Opakowanie' and 'Porcja' from Open Food Facts when known), then the ones the User added.";

const RECIPE_FIELDS =
  "A Recipe (_tag 'Recipe') is a dish the User saved to log again: its id, name, ingredients, cookedWeight (what the whole finished dish weighs, in g) and servingCount (how many Servings the dish makes). Each ingredient has the food it was taken from ({ _tag: 'CatalogProduct', barcode }, { _tag: 'PersonalProduct', id } or { _tag: 'Recipe', id }, which may no longer exist), its name and brand, its amount in g or ml, the serving the User picked or null, and its Nutrition Snapshot (nutritionBasis and nutritionValues per 100 g or 100 ml). A Recipe's nutritionBasis is always g: its nutritionValues are per 100 g of the cooked dish, the ingredients' values added up and divided by the cookedWeight; an optional value is null only when no ingredient gives it. servings holds its one Serving, 'Porcja', of cookedWeight divided by servingCount grams. intake is the whole dish's Intake (calories in kcal; protein, carbohydrates, fat and fibre in grams, each ingredient rounded first, as a Food Day adds up) and servingIntake one Serving's.";

const FOOD_FIELDS = `A food is a product or a Recipe. ${PRODUCT_FIELDS} ${RECIPE_FIELDS}`;

const FOOD_REFERENCE =
  "A food is referenced as { _tag: 'CatalogProduct', barcode }, { _tag: 'PersonalProduct', id } or { _tag: 'Recipe', id }. A CatalogProduct the User corrected stands for their PersonalProduct with the same Barcode.";

const PRODUCT_REFERENCE =
  "A product is referenced as { _tag: 'CatalogProduct', barcode } or { _tag: 'PersonalProduct', id }. A CatalogProduct the User corrected stands for their PersonalProduct with the same Barcode.";

const NUTRITION_VALUES_INPUT =
  "nutritionBasis is g or ml, and nutritionValues are per 100 g or 100 ml: calories in kcal (never kJ), protein, carbohydrates and fat in grams, and sugars, saturatedFat, fibre and salt in grams or null when the label does not give them. The values must add up: protein, carbohydrates and fat at most 100 g together, sugars at most the carbohydrates, saturatedFat at most the fat, and calories within 15% (or 5 kcal) of 4 kcal per gram of protein and carbohydrates, 9 per gram of fat and 2 per gram of fibre; otherwise it fails with NutritionValuesInconsistentError, whose field names the value that does not fit (macronutrients, sugars, saturatedFat or calories), with what was given (actual) and what was expected.";

const EATEN_AT =
  "eatenAt is the moment the User ate it, an ISO 8601 date-time with the User's UTC offset, such as 2026-12-06T19:30:00+01:00 (a trailing Z is not accepted; write +00:00). Its date in that offset is the Day the entry belongs to.";

const FOOD_ENTRY_FIELDS =
  "A Food Entry has its id, its Day (YYYY-MM-DD), its meal ('breakfast', 'lunch', 'dinner' or 'snack'), eatenAt (ISO 8601 with the User's offset), the food it was logged from ({ _tag: 'CatalogProduct', barcode }, { _tag: 'PersonalProduct', id } or { _tag: 'Recipe', id }, which may no longer exist), the food's name and brand, the amount in g or ml by its nutritionBasis, the serving the User picked ({ name, count }, such as 1.5 of 'Opakowanie') or null for a plain amount, and the Nutrition Snapshot: nutritionBasis and nutritionValues per 100 g or 100 ml taken when it was logged. Later changes to the food never change it.";

export const SearchProducts = defineContract("body_os.search_products", {
  title: "Search products",
  description:
    "Search the Catalog, Nutrition's verified basic products (verified: true, keyed by slug code with source attribution such as 'ANSES Ciqual 2025' or 'USDA FoodData Central') and copy of the products Open Food Facts lists as sold in Poland (verified: false, keyed by numeric Barcode with attribution 'Open Food Facts'), by name, brand and aliases. Every word of the query must match the start of a word in the name, brand or aliases; case and Polish diacritics are ignored, so 'twarog' finds 'Twaróg' and 'sky' finds 'Skyr'. When no product matches, the search forgives a typo in each word. The search covers the signed-in User's Recipes, Personal Products and the foods they logged before too. The answer has one section per source, in the order to show them: the RecipesSection ('Twoje przepisy', its recipes), the PersonalProductsSection ('Twoje produkty'), the EatenBeforeSection ('Jadłeś wcześniej') and the CatalogSection. Each section has the number of matches (count) and at most limit of them (1 to 50, 20 by default): those that match whole words first, then by name for Recipes and Personal Products and verified products then the most popular for the Catalog. The EatenBeforeSection lists foods instead: each a product or Recipe with the amount and serving the User last logged it with and when (lastEatenAt), the most recently eaten first. A food shows in one section only: a food the User ate before leaves the others. A Catalog Product the User corrected is left out of the CatalogSection; their Personal Product with its Barcode stands for it. To log a food, pass its reference to body_os.log_food. " +
    FOOD_FIELDS,
  input: Schema.Struct({ query: SearchQuery, limit: Schema.optional(SearchLimit) }),
  output: FoodSearch,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/products" },
});

export const FindProductByBarcode = defineContract("body_os.find_product_by_barcode", {
  title: "Find a product by its barcode",
  description:
    "Return the product with the given CatalogCode: either a numeric Barcode (the 8 to 14 digits printed under the bars: EAN-13, EAN-8, UPC-A or UPC-E) or a verified CatalogProduct slug code (such as 'jajko-kurze'). For a numeric Barcode, returns the signed-in User's Personal Product with that Barcode first, then the Catalog Product; a 12-digit UPC-A also finds the product stored with a leading zero. For a slug code, returns the matching verified Catalog Product. Fails with ProductNotFoundError when no product has that code. " +
    PRODUCT_FIELDS,
  input: Schema.Struct({ barcode: CatalogCode }),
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
    "Star (favourite: true) or unstar (favourite: false) a Food, a product or a Recipe, for the signed-in User, to keep it one tap away in body_os.list_favourites. Starring twice or unstarring a Food that is not a Favourite changes nothing. " +
    FOOD_REFERENCE +
    " Deleting a Recipe or a Personal Product removes its Favourite. Fails with ProductNotFoundError, PersonalProductNotFoundError or RecipeNotFoundError when starring a food that does not exist.",
  input: Schema.Struct({ food: FoodReference, favourite: Schema.Boolean }),
  output: Schema.Void,
  failure: Schema.Union([ProductNotFoundError, PersonalProductNotFoundError, RecipeNotFoundError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/favourites" },
});

export const ListFavourites = defineContract("body_os.list_favourites", {
  title: "List favourites",
  description:
    "List the signed-in User's Favourites, products and Recipes, the most recently starred first. A Catalog Product that left the Catalog is left out. " +
    FOOD_FIELDS,
  input: Schema.Struct({}),
  output: Schema.Struct({ favourites: Schema.Array(Food) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/favourites" },
});

export const LogFood = defineContract("body_os.log_food", {
  title: "Log food",
  description:
    "Log one or more Food Entries for the signed-in User at once (1 to 50), such as '200 g twarogu na kolację'. Each entry needs an id the caller picks (a UUID; pick a new random one per entry), the food (" +
    FOOD_REFERENCE +
    " Find it with body_os.search_products, body_os.find_product_by_barcode or body_os.list_recipes) and the amount in g or ml by the food's Nutrition Basis (above 0, at most 100000; a Recipe is always in g of the cooked dish). When the User picked a Serving, also send serving: { name, count } (count above 0, at most 100), with amount already equal to count times the Serving's amount, such as 1.5 'Opakowanie' of 200 g as amount 300, or one 'Porcja' of a Recipe as its Serving's amount. Optional: meal ('breakfast' Śniadanie, 'lunch' Obiad, 'dinner' Kolacja, 'snack' Przekąska) and eatenAt. " +
    EATEN_AT +
    " Leave out eatenAt for now (in UTC, so send it with the User's offset when you know it), and meal for the one that fits the hour: breakfast from 04:00, lunch from 11:00, dinner from 16:00, snack from 22:00. Each entry keeps a Nutrition Snapshot of the food's values, for a Recipe its values per 100 g of the cooked dish, so changing or deleting the food later never changes the entry. Logging an id that is already logged changes nothing and returns the stored entry, even when the rest of the entry differs, so a retried call never logs twice; change an entry with body_os.update_food_entry. To copy yesterday's entries, read that Day with body_os.get_food_day and log the chosen ones with new ids. Returns the entries in the order given. Fails with FoodDayClosedError when a new entry falls on a Full Day (reopen it with body_os.reopen_food_day first), and with ProductNotFoundError, PersonalProductNotFoundError or RecipeNotFoundError when a food does not exist; then nothing is logged. " +
    FOOD_ENTRY_FIELDS,
  input: Schema.Struct({ entries: NewFoodEntries }),
  output: Schema.Struct({ entries: Schema.Array(FoodEntry) }),
  failure: Schema.Union([
    FoodDayClosedError,
    ProductNotFoundError,
    PersonalProductNotFoundError,
    RecipeNotFoundError,
  ]),
  annotations: { idempotent: true },
  http: { method: "POST", path: "/food-entries", status: 201 },
});

export const UpdateFoodEntry = defineContract("body_os.update_food_entry", {
  title: "Update a food entry",
  description:
    "Change one of the signed-in User's Food Entries: its amount, its meal or when it was eaten. Send only what changes. amount (g or ml) comes with serving: { name, count } when the User picked a Serving, and an amount sent without serving is a plain amount. serving is read only together with amount. meal is 'breakfast', 'lunch', 'dinner' or 'snack'. " +
    EATEN_AT +
    " A new eatenAt can move the entry to another Day. The Nutrition Snapshot stays as it was logged. Returns the changed entry. Fails with FoodEntryNotFoundError when the User has no entry with that id, and FoodDayClosedError when the entry's Day or the Day it moves to is a Full Day. " +
    FOOD_ENTRY_FIELDS,
  input: Schema.Struct({ id: FoodEntryId, ...FoodEntryChanges.fields }),
  output: FoodEntry,
  failure: Schema.Union([FoodEntryNotFoundError, FoodDayClosedError]),
  annotations: { idempotent: true },
  http: { method: "PATCH", path: "/food-entries/:id" },
});

export const DeleteFoodEntry = defineContract("body_os.delete_food_entry", {
  title: "Delete a food entry",
  description:
    "Delete one of the signed-in User's Food Entries for good. Deleting an entry that is not there changes nothing, so a retried call succeeds. Fails with FoodDayClosedError when the entry's Day is a Full Day.",
  input: Schema.Struct({ id: FoodEntryId }),
  output: Schema.Void,
  failure: FoodDayClosedError,
  annotations: { destructive: true, idempotent: true },
  http: { method: "DELETE", path: "/food-entries/:id" },
});

export const SetMealTime = defineContract("body_os.set_meal_time", {
  title: "Set the time of a meal",
  description:
    "Move a whole Meal of the signed-in User to another time on its Day. A Meal's time is the earliest eatenAt of its Food Entries; every entry of the Meal moves by the same span, so the gaps between them stay. " +
    EATEN_AT +
    " Returns the Meal's entries. Fails with MealNotFoundError when the Day has no entry in that meal, EatenAtOutsideDayError when eatenAt or a moved entry would leave the Day, and FoodDayClosedError when the Day is a Full Day.",
  input: Schema.Struct({ day: Day, meal: Meal, eatenAt: EatenAt }),
  output: Schema.Struct({ entries: Schema.Array(FoodEntry) }),
  failure: Schema.Union([MealNotFoundError, EatenAtOutsideDayError, FoodDayClosedError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/food-days/:day/meals/:meal" },
});

export const GetFoodDay = defineContract("body_os.get_food_day", {
  title: "Get a food day",
  description:
    "Return the signed-in User's Food Day for one Day (YYYY-MM-DD) in one call. meals holds the Meals that have entries, by time: each with its meal, eatenAt (the earliest entry's), intake and entries by eatenAt. Each entry also has its intake and an amountLabel in Polish, such as '1,5 opakowania · 300 g'. intake is the Day's Intake: calories in kcal and protein, carbohydrates, fat and fibre in grams. An entry's values are its amount times its snapshot, rounded to whole kcal and tenths of a gram, and a Meal and the Day add up those rounded values. goal is the Nutrition Goal in force that Day, with its Derived Targets (protein, fat, carbohydrates, fibre in grams), or null before the User set one. remaining is the goal's calories minus the Day's calories, below zero when the Day is over the goal ('Ponad cel o'), null without a goal. proteinPerKilogram is the Day's protein per kilogram of the goal's referenceWeight, null without a goal. closedAt is when the User closed the Day as a Full Day, or null. A Day with no entries answers with no meals and zero intake. " +
    FOOD_ENTRY_FIELDS,
  input: Schema.Struct({ day: Day }),
  output: FoodDay,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/food-days/:day" },
});

export const ListFoodDays = defineContract("body_os.list_food_days", {
  title: "List food days",
  description:
    "Return one summary per Day from `from` to `to` (YYYY-MM-DD, both included), oldest first, Days without entries included: the Day's intake (calories in kcal; protein, carbohydrates, fat and fibre in grams, added up as body_os.get_food_day does), full (true when the User closed it as a Full Day, saying it holds everything they ate) the Nutrition Goal in force that Day with its Derived Targets, or null, and lastEatenAt, the eatenAt of the Day's last entry with the offset it was logged with, or null without entries. Only Full Days tell what the User really ate. The range may span at most 366 Days; a range that ends before it starts or is longer fails with FoodDayRangeInvalidError.",
  input: Schema.Struct({ from: Day, to: Day }),
  output: Schema.Struct({ days: Schema.Array(FoodDaySummary) }),
  failure: FoodDayRangeInvalidError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/food-days" },
});

export const ListRecentFoods = defineContract("body_os.list_recent_foods", {
  title: "List recent foods",
  description:
    "List the foods the signed-in User logged in the last 30 days ('Ostatnie'), the most recently eaten first, at most limit of them (1 to 50, 20 by default). Each has the food, a product or a Recipe, the amount and serving the User last logged it with (the Default Serving the '+' logs again) and when they last ate it (lastEatenAt). A food deleted since is left out. " +
    FOOD_FIELDS,
  input: Schema.Struct({ limit: Schema.optional(RecentFoodsLimit) }),
  output: Schema.Struct({ foods: Schema.Array(RecentFood) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/recent-foods" },
});

export const CloseFoodDay = defineContract("body_os.close_food_day", {
  title: "Close a food day",
  description:
    "Close one of the signed-in User's Days (YYYY-MM-DD) as a Full Day ('Tak, dzień pełny'): the User says its Food Entries hold everything they ate, so it counts toward Energy Expenditure. A Full Day takes no new, changed or deleted entries until it is reopened with body_os.reopen_food_day. Closing a closed Day changes nothing and keeps the moment it was first closed. Returns the Day and closedAt. Fails with FoodDayEmptyError when the Day has no entries.",
  input: Schema.Struct({ day: Day }),
  output: DayClosure,
  failure: FoodDayEmptyError,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/food-days/:day/closure" },
});

export const ReopenFoodDay = defineContract("body_os.reopen_food_day", {
  title: "Reopen a food day",
  description:
    "Reopen one of the signed-in User's Full Days (YYYY-MM-DD) ('otwórz ponownie'), so it takes entries again and no longer counts as a Full Day. Reopening an open Day changes nothing.",
  input: Schema.Struct({ day: Day }),
  output: Schema.Void,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "DELETE", path: "/food-days/:day/closure" },
});

export const SetNutritionGoal = defineContract("body_os.set_nutrition_goal", {
  title: "Set the nutrition goal",
  description:
    "Set the signed-in User's Nutrition Goal: calories a day (whole kcal, 1000 to 6000), the Protein Target in grams per kilogram (proteinPerKilogram, 0.8 to 3.0), the referenceWeight in kg it was set at (30 to 300, the User's Weight Trend), and optionally the pace it was set for: 0 (maintain), -0.25 or -0.5 kg a week, or null. `day` is the User's today (YYYY-MM-DD); leave it out for today in UTC. Optional `effective` controls when the goal takes effect: 'today' applies immediately from `day` and removes any goal queued for a later Day (used when the User explicitly revises their goal from today); 'tomorrow' applies from the next Day; omitting `effective` keeps the default rule (the first goal, the Starting Goal, applies from today, and setting a goal again on the Day the Starting Goal was set corrects it, while subsequent goals apply from the next Day). Past Days always keep the goal they had. Setting a goal twice for the same Day keeps the last. Returns the goal with appliesFrom, setAt and its Derived Targets: protein (proteinPerKilogram times referenceWeight), fat (0.9 g per kg), carbohydrates (the calories left at 4 kcal/g of protein and carbohydrates and 9 kcal/g of fat) and fibre (30 g), each rounded to 5 g.",
  input: Schema.Struct({ day: Schema.optional(Day), ...NewNutritionGoal.fields }),
  output: NutritionGoal,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/nutrition-goal" },
});

const INGREDIENTS_INPUT =
  "name is 1 to 200 characters. ingredients (1 to 50) are each a food (" +
  FOOD_REFERENCE +
  " Find it with body_os.search_products or body_os.find_product_by_barcode), its amount in g or ml by the food's Nutrition Basis (above 0, at most 100000) and, when the User picked a Serving, serving: { name, count } with amount equal to count times the Serving's amount. cookedWeight is what the whole finished dish weighs, in g (above 0, at most 100000): weigh it, cooking adds or loses water. servingCount is how many Servings the dish makes (1 to 50); a Serving is cookedWeight divided by servingCount. A cookedWeight lighter than the ingredients' values allow (more than 100 g of protein, carbohydrates and fat or 900 kcal per 100 g) fails with CookedWeightTooLowError, with the minimum in g.";

export const CreateRecipe = defineContract("body_os.create_recipe", {
  title: "Create a recipe",
  description:
    "Save a Recipe for the signed-in User ('Nowy przepis'): a dish they cook once and log for days, by Serving or in grams, with body_os.log_food. " +
    INGREDIENTS_INPUT +
    " Each ingredient keeps a Nutrition Snapshot of its food's values now. Fails with ProductNotFoundError, PersonalProductNotFoundError or RecipeNotFoundError when an ingredient's food does not exist. Returns the Recipe. " +
    RECIPE_FIELDS,
  input: RecipeDetails,
  output: Recipe,
  failure: Schema.Union([
    CookedWeightTooLowError,
    ProductNotFoundError,
    PersonalProductNotFoundError,
    RecipeNotFoundError,
  ]),
  http: { method: "POST", path: "/recipes", status: 201 },
});

export const UpdateRecipe = defineContract("body_os.update_recipe", {
  title: "Update a recipe",
  description:
    "Replace the name, ingredients, cookedWeight and servingCount of one of the signed-in User's Recipes with the ones given. " +
    INGREDIENTS_INPUT +
    " An ingredient whose food is already in the Recipe keeps its Nutrition Snapshot with the new amount; a new food's snapshot is taken now. Food Entries already logged from the Recipe keep the values they were logged with. Fails with RecipeNotFoundError when the User has no Recipe with that id, and ProductNotFoundError, PersonalProductNotFoundError or RecipeNotFoundError when a new ingredient's food does not exist. Returns the Recipe. " +
    RECIPE_FIELDS,
  input: Schema.Struct({ id: RecipeId, ...RecipeDetails.fields }),
  output: Recipe,
  failure: Schema.Union([
    RecipeNotFoundError,
    CookedWeightTooLowError,
    ProductNotFoundError,
    PersonalProductNotFoundError,
  ]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/recipes/:id" },
});

export const DeleteRecipe = defineContract("body_os.delete_recipe", {
  title: "Delete a recipe",
  description:
    "Delete one of the signed-in User's Recipes for good, with its Favourite. Food Entries already logged from it keep its name and values. Fails with RecipeNotFoundError when the User has no Recipe with that id.",
  input: Schema.Struct({ id: RecipeId }),
  output: Schema.Void,
  failure: RecipeNotFoundError,
  annotations: { destructive: true },
  http: { method: "DELETE", path: "/recipes/:id" },
});

export const ListRecipes = defineContract("body_os.list_recipes", {
  title: "List recipes",
  description:
    "List the signed-in User's Recipes ('Przepisy') by name. To log one, pass { _tag: 'Recipe', id } to body_os.log_food with its Serving ('Porcja') or an amount in g. " +
    RECIPE_FIELDS,
  input: Schema.Struct({}),
  output: Schema.Struct({ recipes: Schema.Array(Recipe) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/recipes" },
});

export const CreateRecipeFromMeal = defineContract("body_os.create_recipe_from_meal", {
  title: "Save a meal as a recipe",
  description:
    "Save one Meal of the signed-in User's Day (YYYY-MM-DD) as a Recipe ('Zapisz jako przepis'): its Food Entries, by time, become the ingredients with their amounts, servings and Nutrition Snapshots. name is 1 to 200 characters. cookedWeight (g, above 0, at most 100000) defaults to the ingredients' amounts added up and servingCount (1 to 50) to 1; correct them with body_os.update_recipe once the dish is weighed. The Food Entries stay as they are. Fails with MealNotFoundError when the Day has no entry in that meal, and CookedWeightTooLowError when cookedWeight is lighter than the ingredients' values allow, with the minimum in g. Returns the Recipe. " +
    RECIPE_FIELDS,
  input: Schema.Struct({
    day: Day,
    meal: Meal,
    name: RecipeDetails.fields.name,
    cookedWeight: Schema.optional(CookedWeight),
    servingCount: Schema.optional(RecipeServingCount),
  }),
  output: Recipe,
  failure: Schema.Union([MealNotFoundError, CookedWeightTooLowError]),
  http: { method: "POST", path: "/recipes/from-meal", status: 201 },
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
  LogFood,
  UpdateFoodEntry,
  DeleteFoodEntry,
  SetMealTime,
  GetFoodDay,
  ListFoodDays,
  ListRecentFoods,
  CloseFoodDay,
  ReopenFoodDay,
  SetNutritionGoal,
  CreateRecipe,
  UpdateRecipe,
  DeleteRecipe,
  ListRecipes,
  CreateRecipeFromMeal,
] as const;

export class NutritionHttpApi extends toHttpApiGroup("nutrition", NutritionContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/nutrition")
  .annotateMerge(OpenApi.annotations({ title: "Nutrition" })) {}

export const NutritionToolkit = toToolkit(NutritionContracts);
