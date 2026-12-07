import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { RecipeId } from "@body-os/domain/nutrition/food-reference";
import { addIntakes, intakeOf } from "@body-os/domain/nutrition/intake";
import type { Intake } from "@body-os/domain/nutrition/intake";
import type { CookedWeightTooLowError } from "@body-os/domain/nutrition/nutrition.errors";
import {
  checkCookedWeight,
  defaultCookedWeight,
  Ingredient,
  RecipeDetails,
  recipeValues,
} from "@body-os/domain/nutrition/recipe";
import type { Recipe } from "@body-os/domain/nutrition/recipe";
import { Option, Result, Schema } from "effect";
import { Atom } from "effect/reactivity";

import type { MealTarget } from "./food-flows.ts";
import type { PickedFood } from "./food-target.ts";

export type RecipeDraft = {
  readonly recipe: RecipeId | undefined;
  readonly fromMeal: MealTarget | undefined;
  readonly name: string;
  readonly ingredients: ReadonlyArray<Ingredient>;
  readonly cookedWeight: number | undefined;
  readonly servingCount: number;
};

export const newRecipeDraft: RecipeDraft = {
  recipe: undefined,
  fromMeal: undefined,
  name: "",
  ingredients: [],
  cookedWeight: undefined,
  servingCount: 1,
};

export const recipeDraft = Atom.make<RecipeDraft>(newRecipeDraft).pipe(Atom.keepAlive);

export const draftOfRecipe = (recipe: Recipe): RecipeDraft => ({
  recipe: recipe.id,
  fromMeal: undefined,
  name: recipe.name,
  ingredients: recipe.ingredients,
  cookedWeight: recipe.cookedWeight,
  servingCount: recipe.servingCount,
});

const ingredientOfDayEntry = (entry: FoodDayEntry): Ingredient =>
  new Ingredient({
    food: entry.food,
    name: entry.name,
    brand: entry.brand,
    amount: entry.amount,
    serving: entry.serving,
    nutritionBasis: entry.nutritionBasis,
    nutritionValues: entry.nutritionValues,
  });

export const draftOfMeal = (
  target: MealTarget,
  entries: ReadonlyArray<FoodDayEntry>,
): RecipeDraft => ({
  ...newRecipeDraft,
  fromMeal: target,
  ingredients: entries.map(ingredientOfDayEntry),
});

export const ingredientOfPick = (picked: PickedFood): Ingredient => new Ingredient(picked);

export const withIngredients = (
  draft: RecipeDraft,
  added: ReadonlyArray<Ingredient>,
): RecipeDraft => ({
  ...draft,
  fromMeal: undefined,
  ingredients: [...draft.ingredients, ...added],
});

export const withoutIngredient = (draft: RecipeDraft, index: number): RecipeDraft => ({
  ...draft,
  fromMeal: undefined,
  ingredients: draft.ingredients.filter((_, at) => at !== index),
});

export const cookedWeightOf = (draft: RecipeDraft): number =>
  draft.cookedWeight ?? defaultCookedWeight(draft.ingredients);

export const ingredientIntake = (ingredient: Ingredient): Intake =>
  intakeOf(ingredient.amount, ingredient.nutritionValues);

export const totalIntake = (draft: RecipeDraft): Intake =>
  addIntakes(draft.ingredients.map(ingredientIntake));

export const checkDraft = (draft: RecipeDraft): Result.Result<number, CookedWeightTooLowError> =>
  checkCookedWeight(draft.ingredients, cookedWeightOf(draft));

export type ServingPreview = { readonly amount: number; readonly intake: Intake };

export const servingPreview = (draft: RecipeDraft): Option.Option<ServingPreview> => {
  const cookedWeight = cookedWeightOf(draft);

  if (draft.ingredients.length === 0 || cookedWeight <= 0 || Result.isFailure(checkDraft(draft))) {
    return Option.none();
  }

  const amount = cookedWeight / draft.servingCount;

  return Option.some({
    amount,
    intake: intakeOf(amount, recipeValues(draft.ingredients, cookedWeight)),
  });
};

const decodeDetails = Schema.decodeUnknownOption(RecipeDetails);

export const detailsOf = (draft: RecipeDraft): Option.Option<RecipeDetails> =>
  decodeDetails({
    name: draft.name.trim(),
    ingredients: draft.ingredients.map(({ food, amount, serving }) => ({ food, amount, serving })),
    cookedWeight: cookedWeightOf(draft),
    servingCount: draft.servingCount,
  });
