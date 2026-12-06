import { Result } from "effect";

import type { NutritionValues } from "./nutrition-values.ts";
import { NutritionValuesInconsistentError } from "./nutrition.errors.ts";

export const KCAL_PER_GRAM = { protein: 4, carbohydrates: 4, fat: 9, fibre: 2 } as const;

export const CALORIES_TOLERANCE = 0.15;

export const CALORIES_ALLOWANCE = 5;

export const MACRONUTRIENTS_MAX = 100;

export const expectedCalories = (values: NutritionValues): number =>
  values.protein * KCAL_PER_GRAM.protein +
  values.carbohydrates * KCAL_PER_GRAM.carbohydrates +
  values.fat * KCAL_PER_GRAM.fat +
  (values.fibre ?? 0) * KCAL_PER_GRAM.fibre;

const inconsistent = (
  field: NutritionValuesInconsistentError["field"],
  actual: number,
  expected: number,
) => Result.fail(new NutritionValuesInconsistentError({ field, actual, expected }));

export const checkConsistency = (
  values: NutritionValues,
): Result.Result<NutritionValues, NutritionValuesInconsistentError> => {
  const macronutrients = values.protein + values.carbohydrates + values.fat;

  if (macronutrients > MACRONUTRIENTS_MAX) {
    return inconsistent("macronutrients", macronutrients, MACRONUTRIENTS_MAX);
  }

  if (values.sugars !== null && values.sugars > values.carbohydrates) {
    return inconsistent("sugars", values.sugars, values.carbohydrates);
  }

  if (values.saturatedFat !== null && values.saturatedFat > values.fat) {
    return inconsistent("saturatedFat", values.saturatedFat, values.fat);
  }

  const expected = expectedCalories(values);
  const tolerance = Math.max(expected * CALORIES_TOLERANCE, CALORIES_ALLOWANCE);

  if (Math.abs(values.calories - expected) > tolerance) {
    return inconsistent("calories", values.calories, expected);
  }

  return Result.succeed(values);
};
