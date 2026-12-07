import type { Meal } from "@body-os/domain/nutrition/meal";

import { m } from "../../paraglide/messages.js";

export const mealName: Readonly<Record<Meal, () => string>> = {
  breakfast: m.food_meal_breakfast,
  lunch: m.food_meal_lunch,
  dinner: m.food_meal_dinner,
  snack: m.food_meal_snack,
};

export const addMealLabel: Readonly<Record<Meal, () => string>> = {
  breakfast: m.food_add_breakfast,
  lunch: m.food_add_lunch,
  dinner: m.food_add_dinner,
  snack: m.food_add_snack,
};

export const addToMealLabel: Readonly<Record<Meal, () => string>> = {
  breakfast: m.food_add_to_breakfast,
  lunch: m.food_add_to_lunch,
  dinner: m.food_add_to_dinner,
  snack: m.food_add_to_snack,
};

export const copyIntoLabel: Readonly<Record<Meal, (inputs: { readonly day: string }) => string>> = {
  breakfast: m.food_yesterday_into_breakfast,
  lunch: m.food_yesterday_into_lunch,
  dinner: m.food_yesterday_into_dinner,
  snack: m.food_yesterday_into_snack,
};

const isFew = (count: number) => {
  const lastDigit = count % 10;
  const lastTwoDigits = count % 100;

  return lastDigit >= 2 && lastDigit <= 4 && (lastTwoDigits < 12 || lastTwoDigits > 14);
};

export const copyButtonLabel = (count: number, kcal: string): string => {
  if (count === 0) return m.food_yesterday_add_none();

  if (count === 1) return m.food_yesterday_add_one({ kcal });

  return isFew(count)
    ? m.food_yesterday_add_few({ count, kcal })
    : m.food_yesterday_add_many({ count, kcal });
};

export const recipeServingsLabel = (servingCount: number, amount: string): string => {
  if (servingCount === 1) return m.food_recipes_servings_one({ amount });

  return isFew(servingCount)
    ? m.food_recipes_servings_few({ count: servingCount, amount })
    : m.food_recipes_servings_many({ count: servingCount, amount });
};
