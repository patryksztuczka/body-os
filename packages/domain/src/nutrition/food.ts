import { Schema } from "effect";
import type { DateTime } from "effect";

import { CatalogProduct } from "./catalog-product.ts";
import type { Brand } from "./catalog-product.ts";
import { dayOfEatenAt, FoodEntry } from "./food-entry.ts";
import type { NewFoodEntry } from "./food-entry.ts";
import { FoodReference, isSameFood } from "./food-reference.ts";
import { defaultMeal } from "./meal.ts";
import { PersonalProduct } from "./personal-product.ts";
import { Recipe } from "./recipe.ts";

export const Food = Schema.Union([CatalogProduct, PersonalProduct, Recipe]).pipe(
  Schema.toTaggedUnion("_tag"),
);

export type Food = typeof Food.Type;

export const foodReferenceOf = (food: Food): FoodReference =>
  Food.match(food, {
    CatalogProduct: ({ barcode }) => FoodReference.cases.CatalogProduct.make({ barcode }),
    PersonalProduct: ({ id }) => FoodReference.cases.PersonalProduct.make({ id }),
    Recipe: ({ id }) => FoodReference.cases.Recipe.make({ id }),
  });

export const brandOf = (food: Food): Brand | null =>
  Food.match(food, {
    CatalogProduct: ({ brand }) => brand,
    PersonalProduct: ({ brand }) => brand,
    Recipe: () => null,
  });

export const isFoodOf = (food: Food, reference: FoodReference): boolean =>
  isSameFood(foodReferenceOf(food), reference);

export const loggedEntryOf = (
  input: NewFoodEntry,
  food: Food,
  eatenAt: DateTime.Zoned,
): FoodEntry =>
  new FoodEntry({
    id: input.id,
    day: dayOfEatenAt(eatenAt),
    meal: input.meal ?? defaultMeal(eatenAt),
    eatenAt,
    food: foodReferenceOf(food),
    name: food.name,
    brand: brandOf(food),
    amount: input.amount,
    serving: input.serving ?? null,
    nutritionBasis: food.nutritionBasis,
    nutritionValues: food.nutritionValues,
  });
