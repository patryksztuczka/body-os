import { implement } from "@body-os/capability";
import { FavouritesService, ProductsService } from "@body-os/core/nutrition";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  AddServing,
  CreatePersonalProduct,
  DeletePersonalProduct,
  FindProductByBarcode,
  ListFavourites,
  SearchProducts,
  SetFavourite,
  UpdatePersonalProduct,
} from "@body-os/domain/nutrition/nutrition.contracts";
import { Serving } from "@body-os/domain/nutrition/serving";
import { Effect } from "effect";

export const NutritionCapabilities = [
  implement(SearchProducts, ({ query, limit }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.search(user.id, query, limit);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(FindProductByBarcode, ({ barcode }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return { product: yield* products.findByBarcode(user.id, barcode) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(CreatePersonalProduct, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.createPersonalProduct(user.id, input);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(UpdatePersonalProduct, ({ id, ...input }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.updatePersonalProduct(user.id, id, input);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(DeletePersonalProduct, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return yield* products.deletePersonalProduct(user.id, id);
    }).pipe(Effect.catchTag("NutritionStorageError", (error) => Effect.die(error))),
  ),
  implement(AddServing, ({ product, name, amount }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const products = yield* ProductsService;

      return {
        product: yield* products.addServing(user.id, product, new Serving({ name, amount })),
      };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(SetFavourite, ({ food, favourite }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const favourites = yield* FavouritesService;

      return yield* favourites.setFavourite(user.id, food, favourite);
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
  implement(ListFavourites, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const favourites = yield* FavouritesService;

      return { favourites: yield* favourites.listFavourites(user.id) };
    }).pipe(
      Effect.catchTag(["CatalogStorageError", "NutritionStorageError"], (error) =>
        Effect.die(error),
      ),
    ),
  ),
] as const;
