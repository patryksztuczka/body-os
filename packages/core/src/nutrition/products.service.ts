import type { Barcode, CatalogProduct } from "@body-os/domain/nutrition/catalog-product";
import {
  CatalogSection,
  FoodSearch,
  SEARCH_LIMIT_DEFAULT,
} from "@body-os/domain/nutrition/food-search";
import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { ProductNotFoundError } from "@body-os/domain/nutrition/nutrition.errors";
import { Context, Effect, Layer, Option } from "effect";

import { barcodeCandidates } from "./barcode.ts";
import { toCatalogProduct } from "./catalog-product.ts";
import type { CatalogStorageError } from "./catalog.errors.ts";
import { CatalogStore } from "./catalog.store.ts";
import type { CatalogMatches } from "./catalog.store.ts";
import { searchWords } from "./search-words.ts";

export interface ProductsServiceApi {
  readonly search: (
    query: SearchQuery,
    limit?: number,
  ) => Effect.Effect<FoodSearch, CatalogStorageError>;
  readonly findByBarcode: (
    barcode: Barcode,
  ) => Effect.Effect<CatalogProduct, ProductNotFoundError | CatalogStorageError>;
}

const NO_MATCHES: CatalogMatches = { count: 0, products: [] };

export class ProductsService extends Context.Service<ProductsService, ProductsServiceApi>()(
  "body-os/core/nutrition/ProductsService",
  {
    make: Effect.gen(function* () {
      const catalog = yield* CatalogStore;

      const searchCatalog = (query: SearchQuery, limit: number) =>
        Option.match(searchWords(query), {
          onNone: () => Effect.succeed(NO_MATCHES),
          onSome: (words) =>
            catalog.search(words, "prefix", limit).pipe(
              Effect.filterOrElse(
                (matches) => matches.count > 0,
                () => catalog.search(words, "similar", limit),
              ),
            ),
        });

      const search = Effect.fn("ProductsService.search")(function* (
        query: SearchQuery,
        limit: number = SEARCH_LIMIT_DEFAULT,
      ) {
        const matches = yield* searchCatalog(query, limit);

        return new FoodSearch({
          query,
          sections: [
            new CatalogSection({
              count: matches.count,
              products: matches.products.map(toCatalogProduct),
            }),
          ],
        });
      });

      const findByBarcode = Effect.fn("ProductsService.findByBarcode")(function* (
        barcode: Barcode,
      ) {
        const found = yield* catalog.findFirstByBarcode(barcodeCandidates(barcode));

        if (Option.isNone(found)) {
          return yield* new ProductNotFoundError({ barcode });
        }

        return toCatalogProduct(found.value);
      });

      return { search, findByBarcode };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
