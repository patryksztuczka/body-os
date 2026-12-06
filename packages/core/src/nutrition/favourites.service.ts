import type { UserId } from "@body-os/domain/identity/user";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { FavouriteStore } from "./favourite.store.ts";
import { ProductsService } from "./products.service.ts";
import type { FoodLookupError, ProductsStorageError } from "./products.service.ts";

export interface FavouritesServiceApi {
  readonly setFavourite: (
    userId: UserId,
    food: FoodReference,
    favourite: boolean,
  ) => Effect.Effect<void, FoodLookupError | ProductsStorageError>;
  readonly listFavourites: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Food>, ProductsStorageError>;
}

export class FavouritesService extends Context.Service<FavouritesService, FavouritesServiceApi>()(
  "body-os/core/nutrition/FavouritesService",
  {
    make: Effect.gen(function* () {
      const favourites = yield* FavouriteStore;
      const products = yield* ProductsService;

      const star = Effect.fn("FavouritesService.star")(function* (
        userId: UserId,
        food: FoodReference,
      ) {
        const found = yield* products.findFood(userId, food);

        yield* favourites.add(userId, foodReferenceOf(found), yield* DateTime.now);
      });

      const unstar = Effect.fn("FavouritesService.unstar")(function* (
        userId: UserId,
        food: FoodReference,
      ) {
        const found = yield* products.findFood(userId, food).pipe(
          Effect.map(Option.some),
          Effect.catchTags({
            ProductNotFoundError: () => Effect.succeedNone,
            PersonalProductNotFoundError: () => Effect.succeedNone,
            RecipeNotFoundError: () => Effect.succeedNone,
          }),
        );

        yield* favourites.remove(
          userId,
          Option.match(found, { onNone: () => food, onSome: foodReferenceOf }),
        );
      });

      const setFavourite = Effect.fn("FavouritesService.setFavourite")(function* (
        userId: UserId,
        food: FoodReference,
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
