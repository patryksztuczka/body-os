import { implement } from "@body-os/capability";
import { ProductsService } from "@body-os/core/nutrition";
import {
  FindProductByBarcode,
  SearchProducts,
} from "@body-os/domain/nutrition/nutrition.contracts";
import { Effect } from "effect";

export const NutritionCapabilities = [
  implement(SearchProducts, ({ query, limit }) =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      return yield* products.search(query, limit);
    }).pipe(Effect.catchTag("CatalogStorageError", (error) => Effect.die(error))),
  ),
  implement(FindProductByBarcode, ({ barcode }) =>
    Effect.gen(function* () {
      const products = yield* ProductsService;

      return { product: yield* products.findByBarcode(barcode) };
    }).pipe(Effect.catchTag("CatalogStorageError", (error) => Effect.die(error))),
  ),
] as const;
