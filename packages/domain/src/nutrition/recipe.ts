import { Result, Schema } from "effect";

import { Brand, ProductName } from "./catalog-product.ts";
import { LoggedServing } from "./food-entry.ts";
import type { FoodEntry } from "./food-entry.ts";
import { FoodReference, RecipeId } from "./food-reference.ts";
import { addIntakes, Intake, intakeOf } from "./intake.ts";
import { CALORIES_MAX, GRAMS_MAX, NutritionBasis, NutritionValues } from "./nutrition-values.ts";
import { CookedWeightTooLowError } from "./nutrition.errors.ts";
import { Amount, AMOUNT_MAX, Serving, ServingName } from "./serving.ts";

export const RECIPE_INGREDIENTS_MAX = 50;

export const RECIPE_SERVING_COUNT_MAX = 50;

export const RECIPE_SERVING_NAME = ServingName.make("Porcja");

const PER_100 = 100;

export const CookedWeight = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(AMOUNT_MAX),
);

export const RecipeServingCount = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: RECIPE_SERVING_COUNT_MAX }),
);

export class Ingredient extends Schema.Class<Ingredient, { readonly ingredient: unique symbol }>(
  "Ingredient",
)({
  food: FoodReference,
  name: ProductName,
  brand: Schema.NullOr(Brand),
  amount: Amount,
  serving: Schema.NullOr(LoggedServing),
  nutritionBasis: NutritionBasis,
  nutritionValues: NutritionValues,
}) {}

export class Recipe extends Schema.TaggedClass<Recipe, { readonly recipe: unique symbol }>()(
  "Recipe",
  {
    id: RecipeId,
    name: ProductName,
    ingredients: Schema.Array(Ingredient),
    cookedWeight: CookedWeight,
    servingCount: RecipeServingCount,
    nutritionBasis: Schema.Literal("g"),
    nutritionValues: NutritionValues,
    servings: Schema.Array(Serving),
    intake: Intake,
    servingIntake: Intake,
  },
) {}

export const ingredientFields = (ingredient: Ingredient) => ({
  food: ingredient.food,
  name: ingredient.name,
  brand: ingredient.brand,
  amount: ingredient.amount,
  serving: ingredient.serving,
  nutritionBasis: ingredient.nutritionBasis,
  nutritionValues: ingredient.nutritionValues,
});

export const NewIngredient = Schema.Struct({
  food: FoodReference,
  amount: Amount,
  serving: Schema.optional(Schema.NullOr(LoggedServing)),
});

export type NewIngredient = typeof NewIngredient.Type;

export const RecipeDetails = Schema.Struct({
  name: ProductName,
  ingredients: Schema.NonEmptyArray(NewIngredient).check(
    Schema.isMaxLength(RECIPE_INGREDIENTS_MAX),
  ),
  cookedWeight: CookedWeight,
  servingCount: RecipeServingCount,
});

export type RecipeDetails = typeof RecipeDetails.Type;

export interface RecipeParts {
  readonly id: RecipeId;
  readonly name: ProductName;
  readonly ingredients: ReadonlyArray<Ingredient>;
  readonly cookedWeight: number;
  readonly servingCount: number;
}

type RequiredField = "calories" | "protein" | "carbohydrates" | "fat";

type OptionalField = "sugars" | "saturatedFat" | "fibre" | "salt";

const amountTimes = (
  ingredients: ReadonlyArray<Ingredient>,
  value: (values: NutritionValues) => number,
) =>
  ingredients.reduce(
    (total, ingredient) => total + ingredient.amount * value(ingredient.nutritionValues),
    0,
  );

const dishTotal = (ingredients: ReadonlyArray<Ingredient>, field: RequiredField) =>
  amountTimes(ingredients, (values) => values[field]) / PER_100;

const optionalDishTotal = (ingredients: ReadonlyArray<Ingredient>, field: OptionalField) =>
  ingredients.some(({ nutritionValues }) => nutritionValues[field] !== null)
    ? amountTimes(ingredients, (values) => values[field] ?? 0) / PER_100
    : null;

export const minimumCookedWeight = (ingredients: ReadonlyArray<Ingredient>): number =>
  Math.ceil(
    Math.max(
      (dishTotal(ingredients, "calories") * PER_100) / CALORIES_MAX,
      dishTotal(ingredients, "protein") +
        dishTotal(ingredients, "carbohydrates") +
        dishTotal(ingredients, "fat"),
      ...(["sugars", "saturatedFat", "fibre", "salt"] as const).map(
        (field) => optionalDishTotal(ingredients, field) ?? 0,
      ),
    ),
  );

export const checkCookedWeight = (
  ingredients: ReadonlyArray<Ingredient>,
  cookedWeight: number,
): Result.Result<number, CookedWeightTooLowError> => {
  const minimum = minimumCookedWeight(ingredients);

  return cookedWeight < minimum
    ? Result.fail(new CookedWeightTooLowError({ cookedWeight, minimum }))
    : Result.succeed(cookedWeight);
};

const per100 = (total: number, cookedWeight: number, maximum: number) =>
  Math.min(maximum, (total * PER_100) / cookedWeight);

const optionalPer100 = (total: number | null, cookedWeight: number) =>
  total === null ? null : per100(total, cookedWeight, GRAMS_MAX);

export const recipeValues = (
  ingredients: ReadonlyArray<Ingredient>,
  cookedWeight: number,
): NutritionValues =>
  new NutritionValues({
    calories: per100(dishTotal(ingredients, "calories"), cookedWeight, CALORIES_MAX),
    protein: per100(dishTotal(ingredients, "protein"), cookedWeight, GRAMS_MAX),
    carbohydrates: per100(dishTotal(ingredients, "carbohydrates"), cookedWeight, GRAMS_MAX),
    fat: per100(dishTotal(ingredients, "fat"), cookedWeight, GRAMS_MAX),
    sugars: optionalPer100(optionalDishTotal(ingredients, "sugars"), cookedWeight),
    saturatedFat: optionalPer100(optionalDishTotal(ingredients, "saturatedFat"), cookedWeight),
    fibre: optionalPer100(optionalDishTotal(ingredients, "fibre"), cookedWeight),
    salt: optionalPer100(optionalDishTotal(ingredients, "salt"), cookedWeight),
  });

export const recipeOf = ({
  id,
  name,
  ingredients,
  cookedWeight,
  servingCount,
}: RecipeParts): Recipe => {
  const nutritionValues = recipeValues(ingredients, cookedWeight);
  const serving = new Serving({ name: RECIPE_SERVING_NAME, amount: cookedWeight / servingCount });

  return new Recipe({
    id,
    name,
    ingredients,
    cookedWeight,
    servingCount,
    nutritionBasis: "g",
    nutritionValues,
    servings: [serving],
    intake: addIntakes(
      ingredients.map(({ amount, nutritionValues: values }) => intakeOf(amount, values)),
    ),
    servingIntake: intakeOf(serving.amount, nutritionValues),
  });
};

export const ingredientOfEntry = (entry: FoodEntry): Ingredient =>
  new Ingredient({
    food: entry.food,
    name: entry.name,
    brand: entry.brand,
    amount: entry.amount,
    serving: entry.serving,
    nutritionBasis: entry.nutritionBasis,
    nutritionValues: entry.nutritionValues,
  });

export const defaultCookedWeight = (ingredients: ReadonlyArray<Ingredient>): number =>
  Math.min(
    AMOUNT_MAX,
    Math.max(
      ingredients.reduce((total, { amount }) => total + amount, 0),
      minimumCookedWeight(ingredients),
    ),
  );
