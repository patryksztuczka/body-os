import type { UserId } from "@body-os/domain/identity/user";
import { referenceOf } from "@body-os/domain/nutrition/product";
import type { Product, ProductReference } from "@body-os/domain/nutrition/product";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { FavouriteStore } from "./favourite.store.ts";
import { ProductsService } from "./products.service.ts";
import type { ProductLookupError, ProductsStorageError } from "./products.service.ts";

export interface FavouritesServiceApi {
  readonly setFavourite: (
    userId: UserId,
    food: ProductReference,
    favourite: boolean,
  ) => Effect.Effect<void, ProductLookupError | ProductsStorageError>;
  readonly listFavourites: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Product>, ProductsStorageError>;
}

export class FavouritesService extends Context.Service<FavouritesService, FavouritesServiceApi>()(
  "body-os/core/nutrition/FavouritesService",
  {
    make: Effect.gen(function* () {
      const favourites = yield* FavouriteStore;
      const products = yield* ProductsService;

      const star = Effect.fn("FavouritesService.star")(function* (
        userId: UserId,
        food: ProductReference,
      ) {
        const product = yield* products.find(userId, food);

        yield* favourites.add(userId, referenceOf(product), yield* DateTime.now);
      });

      const unstar = Effect.fn("FavouritesService.unstar")(function* (
        userId: UserId,
        food: ProductReference,
      ) {
        const product = yield* products.find(userId, food).pipe(
          Effect.map(Option.some),
          Effect.catchTags({
            ProductNotFoundError: () => Effect.succeedNone,
            PersonalProductNotFoundError: () => Effect.succeedNone,
          }),
        );

        yield* favourites.remove(
          userId,
          Option.match(product, { onNone: () => food, onSome: referenceOf }),
        );
      });

      const setFavourite = Effect.fn("FavouritesService.setFavourite")(function* (
        userId: UserId,
        food: ProductReference,
        favourite: boolean,
      ) {
        return yield* favourite ? star(userId, food) : unstar(userId, food);
      });

      const listFavourites = Effect.fn("FavouritesService.listFavourites")(function* (
        userId: UserId,
      ) {
        return yield* products.findAll(userId, yield* favourites.list(userId));
      });

      return { setFavourite, listFavourites };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
