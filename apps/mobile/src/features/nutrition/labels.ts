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
