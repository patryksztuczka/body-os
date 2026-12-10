import type { UserId } from "@body-os/domain/identity/user";
import { isBarcode } from "@body-os/domain/nutrition/catalog-product";
import type { Barcode, CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { checkConsistency } from "@body-os/domain/nutrition/consistency-check";
import { foodReferenceOf, isFoodOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { RecipeId } from "@body-os/domain/nutrition/food-reference";
import {
  CatalogSection,
  EatenBeforeSection,
  FoodSearch,
  PersonalProductsSection,
  RecipesSection,
  SEARCH_LIMIT_DEFAULT,
} from "@body-os/domain/nutrition/food-search";
import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import {
  BarcodeTakenError,
  PersonalProductNotFoundError,
  ProductNotFoundError,
  RecipeNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type { NutritionValuesInconsistentError } from "@body-os/domain/nutrition/nutrition.errors";
import type {
  NewPersonalProduct,
  PersonalProduct,
  PersonalProductDetails,
  PersonalProductId,
} from "@body-os/domain/nutrition/personal-product";
import { Product, ProductReference, referenceOf } from "@body-os/domain/nutrition/product";
import {
  RECENT_FOODS_DAYS,
  RECENT_FOODS_LIMIT_DEFAULT,
  RecentFood,
} from "@body-os/domain/nutrition/recent-food";
import type { Serving } from "@body-os/domain/nutrition/serving";
import { Array as Arr, Context, DateTime, Effect, Layer, Option } from "effect";

import { barcodeCandidates } from "./barcode.ts";
import { toCatalogProduct } from "./catalog-product.ts";
import type { CatalogStorageError } from "./catalog.errors.ts";
import { CatalogStore } from "./catalog.store.ts";
import type { CatalogMatches, CatalogProductRecord, WordMatching } from "./catalog.store.ts";
import { FoodEntryStore } from "./food-entry.store.ts";
import type { EatenFood, EatenFoodMatches } from "./food-entry.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";
import { PersonalProductStore } from "./personal-product.store.ts";
import type { PersonalProductMatches, PersonalProductRecord } from "./personal-product.store.ts";
import { RecipeStore } from "./recipe.store.ts";
import type { RecipeMatches } from "./recipe.store.ts";
import { searchWords } from "./search-words.ts";
import { ServingStore } from "./serving.store.ts";

export type ProductsStorageError = CatalogStorageError | NutritionStorageError;

export type ProductLookupError = ProductNotFoundError | PersonalProductNotFoundError;

export type FoodLookupError = ProductLookupError | RecipeNotFoundError;

export interface ProductsServiceApi {
  readonly search: (
    userId: UserId,
    query: SearchQuery,
    limit?: number,
  ) => Effect.Effect<FoodSearch, ProductsStorageError>;
  readonly findByBarcode: (
    userId: UserId,
    barcode: CatalogCode,
  ) => Effect.Effect<Product, ProductNotFoundError | ProductsStorageError>;
  readonly find: (
    userId: UserId,
    product: ProductReference,
  ) => Effect.Effect<Product, ProductLookupError | ProductsStorageError>;
  readonly findFood: (
    userId: UserId,
    food: FoodReference,
  ) => Effect.Effect<Food, FoodLookupError | ProductsStorageError>;
  readonly findAll: (
    userId: UserId,
    foods: ReadonlyArray<FoodReference>,
  ) => Effect.Effect<ReadonlyArray<Food>, ProductsStorageError>;
  readonly createPersonalProduct: (
    userId: UserId,
    input: NewPersonalProduct,
  ) => Effect.Effect<
    PersonalProduct,
    NutritionValuesInconsistentError | BarcodeTakenError | NutritionStorageError
  >;
  readonly updatePersonalProduct: (
    userId: UserId,
    id: PersonalProductId,
    input: PersonalProductDetails,
  ) => Effect.Effect<
    PersonalProduct,
    | PersonalProductNotFoundError
    | NutritionValuesInconsistentError
    | BarcodeTakenError
    | NutritionStorageError
  >;
  readonly deletePersonalProduct: (
    userId: UserId,
    id: PersonalProductId,
  ) => Effect.Effect<void, PersonalProductNotFoundError | NutritionStorageError>;
  readonly addServing: (
    userId: UserId,
    product: ProductReference,
    serving: Serving,
  ) => Effect.Effect<Product, ProductLookupError | ProductsStorageError>;
  readonly listRecent: (
    userId: UserId,
    limit?: number,
  ) => Effect.Effect<ReadonlyArray<RecentFood>, ProductsStorageError>;
}

const NO_CATALOG_MATCHES: CatalogMatches = { count: 0, products: [] };

const NO_PERSONAL_MATCHES: PersonalProductMatches = { count: 0, products: [] };

const NO_EATEN_MATCHES: EatenFoodMatches = { count: 0, foods: [] };

const NO_RECIPE_MATCHES: RecipeMatches = { count: 0, recipes: [] };

const notEaten = <A extends Food>(foods: ReadonlyArray<A>, eaten: ReadonlyArray<RecentFood>) =>
  foods.filter((food) => !eaten.some((recent) => isFoodOf(recent.food, foodReferenceOf(food))));

const countLeft = (count: number, found: number, left: number) =>
  Math.max(0, count - (found - left));

const leaveOut = <A extends Product>(
  matches: { readonly count: number; readonly products: ReadonlyArray<A> },
  eaten: ReadonlyArray<RecentFood>,
) => {
  const products = notEaten(matches.products, eaten);

  return { count: countLeft(matches.count, matches.products.length, products.length), products };
};

const leaveOutRecipes = (matches: RecipeMatches, eaten: ReadonlyArray<RecentFood>) => {
  const recipes = notEaten(matches.recipes, eaten);

  return { count: countLeft(matches.count, matches.recipes.length, recipes.length), recipes };
};

export class ProductsService extends Context.Service<ProductsService, ProductsServiceApi>()(
  "body-os/core/nutrition/ProductsService",
  {
    make: Effect.gen(function* () {
      const catalog = yield* CatalogStore;
      const personal = yield* PersonalProductStore;
      const servings = yield* ServingStore;
      const entries = yield* FoodEntryStore;
      const recipes = yield* RecipeStore;

      const withUserServings = (userId: UserId, records: ReadonlyArray<CatalogProductRecord>) =>
        servings
          .listForCatalogProducts(
            userId,
            records.map(({ barcode }) => barcode),
          )
          .pipe(
            Effect.map((saved) =>
              records.map((record) =>
                toCatalogProduct(
                  record,
                  saved.flatMap(({ barcode, serving }) =>
                    barcode === record.barcode ? [serving] : [],
                  ),
                ),
              ),
            ),
          );

      const matchesOf = (
        userId: UserId,
        words: Arr.NonEmptyReadonlyArray<string>,
        matching: WordMatching,
        limit: number,
      ) =>
        Effect.all({
          recipes: recipes.search(userId, words, matching, limit),
          personal: personal.search(userId, words, matching, limit),
          eaten: entries.searchEaten(userId, words, matching, limit),
          catalog: catalog.search(userId, words, matching, limit),
        });

      const searchBoth = (userId: UserId, query: SearchQuery, limit: number) =>
        Option.match(searchWords(query), {
          onNone: () =>
            Effect.succeed({
              recipes: NO_RECIPE_MATCHES,
              personal: NO_PERSONAL_MATCHES,
              eaten: NO_EATEN_MATCHES,
              catalog: NO_CATALOG_MATCHES,
            }),
          onSome: (words) =>
            matchesOf(userId, words, "prefix", limit).pipe(
              Effect.filterOrElse(
                (matches) =>
                  matches.recipes.count +
                    matches.personal.count +
                    matches.eaten.count +
                    matches.catalog.count >
                  0,
                () => matchesOf(userId, words, "similar", limit),
              ),
            ),
        });

      const search = Effect.fn("ProductsService.search")(function* (
        userId: UserId,
        query: SearchQuery,
        limit: number = SEARCH_LIMIT_DEFAULT,
      ) {
        const matches = yield* searchBoth(userId, query, limit);
        const catalogProducts = yield* withUserServings(userId, matches.catalog.products);
        const eaten = yield* recentFoodsOf(userId, matches.eaten.foods);

        return new FoodSearch({
          query,
          sections: [
            new RecipesSection(leaveOutRecipes(matches.recipes, eaten)),
            new PersonalProductsSection(leaveOut(matches.personal, eaten)),
            new EatenBeforeSection({
              count: countLeft(matches.eaten.count, matches.eaten.foods.length, eaten.length),
              foods: eaten,
            }),
            new CatalogSection(
              leaveOut({ count: matches.catalog.count, products: catalogProducts }, eaten),
            ),
          ],
        });
      });

      const findCatalogProduct = Effect.fn("ProductsService.findCatalogProduct")(function* (
        userId: UserId,
        barcodes: Arr.NonEmptyReadonlyArray<CatalogCode>,
      ) {
        const record = yield* catalog.findFirstByBarcode(barcodes);

        if (Option.isNone(record)) {
          return yield* new ProductNotFoundError({ barcode: barcodes[0] });
        }

        const saved = yield* servings.listForCatalogProducts(userId, [record.value.barcode]);

        return toCatalogProduct(
          record.value,
          saved.map(({ serving }) => serving),
        );
      });

      const findProduct = Effect.fn("ProductsService.findProduct")(function* (
        userId: UserId,
        barcodes: Arr.NonEmptyReadonlyArray<CatalogCode>,
      ) {
        const numericBarcodes = barcodes.filter(isBarcode);

        if (Arr.isReadonlyArrayNonEmpty(numericBarcodes)) {
          const personalProduct = yield* personal.findFirstByBarcode(userId, numericBarcodes);

          if (Option.isSome(personalProduct)) {
            return personalProduct.value;
          }
        }

        return yield* findCatalogProduct(userId, barcodes);
      });

      const findPersonalProduct = Effect.fn("ProductsService.findPersonalProduct")(function* (
        userId: UserId,
        id: PersonalProductId,
      ) {
        const personalProduct = yield* personal.findById(userId, id);

        if (Option.isNone(personalProduct)) {
          return yield* new PersonalProductNotFoundError({ id });
        }

        return personalProduct.value;
      });

      const findRecipe = Effect.fn("ProductsService.findRecipe")(function* (
        userId: UserId,
        id: RecipeId,
      ) {
        const recipe = Arr.head(yield* recipes.findByIds(userId, [id]));

        if (Option.isNone(recipe)) {
          return yield* new RecipeNotFoundError({ id });
        }

        return recipe.value;
      });

      const findByBarcode = Effect.fn("ProductsService.findByBarcode")(function* (
        userId: UserId,
        barcode: CatalogCode,
      ) {
        return yield* findProduct(userId, barcodeCandidates(barcode));
      });

      const find = Effect.fn("ProductsService.find")(function* (
        userId: UserId,
        product: ProductReference,
      ): Effect.fn.Return<Product, ProductLookupError | ProductsStorageError> {
        return yield* ProductReference.match<
          Effect.Effect<Product, ProductLookupError | ProductsStorageError>
        >(product, {
          CatalogProduct: ({ barcode }) => findProduct(userId, [barcode]),
          PersonalProduct: ({ id }) => findPersonalProduct(userId, id),
        });
      });

      const findFood = Effect.fn("ProductsService.findFood")(function* (
        userId: UserId,
        food: FoodReference,
      ): Effect.fn.Return<Food, FoodLookupError | ProductsStorageError> {
        return yield* FoodReference.match<
          Effect.Effect<Food, FoodLookupError | ProductsStorageError>
        >(food, {
          CatalogProduct: ({ barcode }) => findProduct(userId, [barcode]),
          PersonalProduct: ({ id }) => findPersonalProduct(userId, id),
          Recipe: ({ id }) => findRecipe(userId, id),
        });
      });

      const findAll = Effect.fn("ProductsService.findAll")(function* (
        userId: UserId,
        foods: ReadonlyArray<FoodReference>,
      ) {
        const personalProducts = yield* personal.findByIds(
          userId,
          foods.flatMap((food) => (FoodReference.guards.PersonalProduct(food) ? [food.id] : [])),
        );

        const catalogRecords = yield* catalog.findByBarcodes(
          foods.flatMap((food) =>
            FoodReference.guards.CatalogProduct(food) ? [food.barcode] : [],
          ),
        );

        const recipeIds = foods.flatMap((food) =>
          FoodReference.guards.Recipe(food) ? [food.id] : [],
        );

        const foundRecipes =
          recipeIds.length === 0 ? [] : yield* recipes.findByIds(userId, recipeIds);

        const catalogProducts = yield* withUserServings(userId, catalogRecords);

        return foods.flatMap((food) =>
          FoodReference.match<ReadonlyArray<Food>>(food, {
            CatalogProduct: ({ barcode }) =>
              catalogProducts.filter((found) => found.barcode === barcode),
            PersonalProduct: ({ id }) => personalProducts.filter((found) => found.id === id),
            Recipe: ({ id }) => foundRecipes.filter((found) => found.id === id),
          }),
        );
      });

      const recentFoodsOf = Effect.fn("ProductsService.recentFoodsOf")(function* (
        userId: UserId,
        eaten: ReadonlyArray<EatenFood>,
      ) {
        if (eaten.length === 0) {
          return [];
        }

        const foods = yield* findAll(
          userId,
          eaten.map(({ food }) => food),
        );

        return eaten.flatMap(({ food, amount, serving, eatenAt }) =>
          foods
            .filter((found) => isFoodOf(found, food))
            .map((found) => new RecentFood({ food: found, amount, serving, lastEatenAt: eatenAt })),
        );
      });

      const listRecent = Effect.fn("ProductsService.listRecent")(function* (
        userId: UserId,
        limit: number = RECENT_FOODS_LIMIT_DEFAULT,
      ) {
        const since = DateTime.subtract(yield* DateTime.now, { days: RECENT_FOODS_DAYS });

        return yield* recentFoodsOf(userId, yield* entries.listEatenSince(userId, since, limit));
      });

      const recordOf = (
        userId: UserId,
        input: PersonalProductDetails,
        savedAt: DateTime.Utc,
      ): PersonalProductRecord => ({
        userId,
        barcode: input.barcode ?? null,
        name: input.name,
        brand: input.brand ?? null,
        nutritionBasis: input.nutritionBasis,
        nutritionValues: input.nutritionValues,
        savedAt,
      });

      const requireBarcodeFree = Effect.fn("ProductsService.requireBarcodeFree")(function* (
        userId: UserId,
        barcode: Barcode | null,
        except: PersonalProductId | null,
      ) {
        if (barcode === null) {
          return;
        }

        const holder = yield* personal.findFirstByBarcode(userId, [barcode]);

        if (Option.isSome(holder) && holder.value.id !== except) {
          return yield* new BarcodeTakenError({ barcode, personalProductId: holder.value.id });
        }
      });

      const createPersonalProduct = Effect.fn("ProductsService.createPersonalProduct")(function* (
        userId: UserId,
        input: NewPersonalProduct,
      ) {
        yield* Effect.fromResult(checkConsistency(input.nutritionValues));

        const record = recordOf(userId, input, yield* DateTime.now);
        const created = yield* personal.insert(record, input.servings ?? []);

        if (Option.isNone(created)) {
          yield* requireBarcodeFree(userId, record.barcode, null);

          return yield* Effect.die(
            new Error("Personal Product insert refused without a Barcode conflict"),
          );
        }

        return created.value;
      });

      const updatePersonalProduct = Effect.fn("ProductsService.updatePersonalProduct")(function* (
        userId: UserId,
        id: PersonalProductId,
        input: PersonalProductDetails,
      ) {
        yield* Effect.fromResult(checkConsistency(input.nutritionValues));

        const record = recordOf(userId, input, yield* DateTime.now);

        yield* requireBarcodeFree(userId, record.barcode, id);

        const replaced = yield* personal.replace(id, record);

        if (Option.isNone(replaced)) {
          return yield* new PersonalProductNotFoundError({ id });
        }

        return replaced.value;
      });

      const deletePersonalProduct = Effect.fn("ProductsService.deletePersonalProduct")(function* (
        userId: UserId,
        id: PersonalProductId,
      ) {
        const removed = yield* personal.remove(userId, id);

        if (!removed) {
          return yield* new PersonalProductNotFoundError({ id });
        }
      });

      const addServing = Effect.fn("ProductsService.addServing")(function* (
        userId: UserId,
        product: ProductReference,
        serving: Serving,
      ) {
        const target = referenceOf(yield* find(userId, product));

        yield* servings.save(userId, target, serving, yield* DateTime.now);

        return yield* find(userId, target);
      });

      return {
        search,
        findByBarcode,
        find,
        findFood,
        findAll,
        createPersonalProduct,
        updatePersonalProduct,
        deletePersonalProduct,
        addServing,
        listRecent,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
