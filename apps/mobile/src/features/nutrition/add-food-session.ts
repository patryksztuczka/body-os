import type { Food } from "@body-os/domain/nutrition/food";
import type { FoodEntry } from "@body-os/domain/nutrition/food-entry";
import { Atom } from "effect/reactivity";

import type { FoodTarget } from "./food-target.ts";
import type { ProductFormStart } from "./product-draft.ts";

export type AddFoodSession = {
  readonly target: FoodTarget;
  readonly picked: Food | undefined;
  readonly added: ReadonlyArray<FoodEntry>;
};

export const addFoodSession = Atom.make<AddFoodSession | undefined>(undefined).pipe(Atom.keepAlive);

export const sessionFor = (target: FoodTarget): AddFoodSession => ({
  target,
  picked: undefined,
  added: [],
});

const SEARCH_PAUSE = "250 millis";

export const searchText = Atom.make("").pipe(Atom.keepAlive);

export const pausedSearchText = Atom.debounce(searchText, SEARCH_PAUSE);

export const productForm = Atom.make<ProductFormStart | undefined>(undefined).pipe(Atom.keepAlive);
