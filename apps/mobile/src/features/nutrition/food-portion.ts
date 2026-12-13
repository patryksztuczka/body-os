import { amountLabel } from "@body-os/domain/nutrition/amount-label";
import { brandOf, Food, foodReferenceOf, isFoodOf } from "@body-os/domain/nutrition/food";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import { LoggedServing, SERVING_COUNT_MAX } from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { intakeOf } from "@body-os/domain/nutrition/intake";
import type { Intake } from "@body-os/domain/nutrition/intake";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";

import { m } from "../../paraglide/messages.js";
import { formatWhole } from "../../shared/decimal.ts";
import { amountOf, isUnit, servingOf } from "./entry-draft.ts";
import type { EntryUnit, Portion, ServingUnit } from "./entry-draft.ts";
import { formatTenths } from "./food-day-view.ts";
import type { PickedFood } from "./food-target.ts";

const PER_100 = 100;

const toTenths = (value: number) => Math.round(value * 10) / 10;

type LastPortion = { readonly amount: number; readonly serving: LoggedServing | null };

export const recentOf = (
  recents: ReadonlyArray<RecentFood>,
  food: FoodReference,
): RecentFood | undefined => recents.find((recent) => isFoodOf(recent.food, food));

const servingUnitsOf = (food: Food): ReadonlyArray<ServingUnit> =>
  food.servings.map((serving) => ({ name: serving.name, size: serving.amount }));

export const defaultPortionOf = (food: Food, last: LastPortion | undefined): Portion => {
  if (last !== undefined) {
    return last.serving === null
      ? { unit: null, quantity: last.amount }
      : {
          unit: { name: last.serving.name, size: toTenths(last.amount / last.serving.count) },
          quantity: last.serving.count,
        };
  }

  const [first] = servingUnitsOf(food);

  return first === undefined ? { unit: null, quantity: PER_100 } : { unit: first, quantity: 1 };
};

export const foodUnitsOf = (food: Food, portion: Portion): ReadonlyArray<EntryUnit> => {
  const offered = servingUnitsOf(food);

  const withCurrent =
    portion.unit === null || offered.some((unit) => isUnit(portion, unit))
      ? offered
      : [portion.unit, ...offered];

  return [...withCurrent, null];
};

export const pickOf = (food: Food, portion: Portion): PickedFood => ({
  food: foodReferenceOf(food),
  name: food.name,
  brand: brandOf(food),
  amount: amountOf(portion),
  serving: servingOf(portion),
  nutritionBasis: food.nutritionBasis,
  nutritionValues: food.nutritionValues,
});

export const intakeOfPortion = (food: Food, portion: Portion): Intake =>
  intakeOf(amountOf(portion), food.nutritionValues);

const sourceOf = (food: Food): string | null =>
  Food.guards.Recipe(food) ? m.food_add_recipe_source() : brandOf(food);

export const portionDetail = (food: Food, portion: Portion): string => {
  const amount = amountOf(portion);

  return [
    sourceOf(food),
    amountLabel(amount, servingOf(portion), food.nutritionBasis),
    m.food_entry_protein({ protein: formatWhole(intakeOf(amount, food.nutritionValues).protein) }),
  ]
    .filter((part) => part !== null)
    .join(" · ");
};

export const per100Detail = (food: Food): string => {
  const [first] = food.servings;

  return [
    sourceOf(food),
    m.food_add_per_100({ basis: food.nutritionBasis }),
    first === undefined
      ? null
      : `${first.name.toLocaleLowerCase("pl")} ${formatTenths(first.amount)} ${food.nutritionBasis}`,
  ]
    .filter((part) => part !== null)
    .join(" · ");
};

export const per100Line = (food: Food): string => {
  const values = food.nutritionValues;

  return m.food_serving_per_100({
    basis: food.nutritionBasis,
    kcal: formatWhole(values.calories),
    protein: formatTenths(values.protein),
    carbohydrates: formatTenths(values.carbohydrates),
    fat: formatTenths(values.fat),
  });
};

export const equivalentCaption = (food: Food, portion: Portion): string => {
  const [first] = food.servings;

  if (portion.unit !== null || first === undefined) return food.nutritionBasis;

  const count = toTenths(amountOf(portion) / first.amount);

  if (count <= 0 || count > SERVING_COUNT_MAX) return food.nutritionBasis;

  const label = amountLabel(
    amountOf(portion),
    new LoggedServing({ name: first.name, count }),
    food.nutritionBasis,
  );

  return `≈ ${label.slice(0, label.indexOf(" · "))}`;
};

export const afterAdding = (foodDay: FoodDay, adding: Intake): string => {
  const protein = formatWhole(foodDay.intake.protein + adding.protein);
  const calories = foodDay.intake.calories + adding.calories;

  if (foodDay.goal === null) {
    return m.food_serving_after_no_goal({ protein, kcal: formatWhole(calories) });
  }

  const left = foodDay.goal.calories - calories;
  const goal = formatWhole(foodDay.goal.targets.protein);

  return left >= 0
    ? m.food_serving_after_goal({ protein, goal, kcal: formatWhole(left) })
    : m.food_serving_after_over({ protein, goal, kcal: formatWhole(-left) });
};
