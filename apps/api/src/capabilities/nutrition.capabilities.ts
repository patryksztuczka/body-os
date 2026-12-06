import { implement } from "@body-os/capability";
import { ProductsService } from "@body-os/core/nutrition";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  FindProductByBarcode,
  SearchProducts,
} from "@body-os/domain/nutrition/nutrition.contracts";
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
] as const;
