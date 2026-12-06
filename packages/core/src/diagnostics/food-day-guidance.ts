import {
  DAY_CLOSED_HINT,
  FIRST_USE_HINT,
  FoodDayGuidance,
  FoodDayHint,
  MealCutoff,
  OVER_GOAL_HINT,
} from "@body-os/domain/diagnostics/food-day-guidance";
import { lastEatenAtOf } from "@body-os/domain/nutrition/food-day";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import { Product } from "@body-os/domain/nutrition/product";
import type { RecentFood } from "@body-os/domain/nutrition/recent-food";
import type { DailyTelemetry } from "@body-os/domain/telemetry/telemetry";
import { Array as Arr, DateTime, Order } from "effect";

import { mealCutoffLabel, mealCutoffOf } from "./meal-cutoff.ts";

export const SUGGESTED_FOODS_COUNT = 2;

export const PROTEIN_PER_KCAL_MIN = 0.05;

export interface FoodDayGuidanceInput {
  readonly foodDay: FoodDay;
  readonly recentFoods: ReadonlyArray<RecentFood>;
  readonly telemetryHistory: ReadonlyArray<DailyTelemetry>;
}

const proteinPerKcalOf = (food: Product): number =>
  food.nutritionValues.calories === 0
    ? 0
    : food.nutritionValues.protein / food.nutritionValues.calories;

const byProteinPerKcal = Order.flip(Order.mapInput(Order.Number, proteinPerKcalOf));

const productKey = (food: Product): string =>
  Product.match(food, {
    CatalogProduct: ({ barcode }) => `catalog:${barcode}`,
    PersonalProduct: ({ id }) => `personal:${id}`,
  });

const isSameFood = (left: RecentFood, right: RecentFood): boolean =>
  productKey(left.food) === productKey(right.food);

export const proteinRichFoods = (
  recentFoods: ReadonlyArray<RecentFood>,
): ReadonlyArray<RecentFood> =>
  Arr.dedupeWith(
    Arr.sort(
      recentFoods.filter(({ food }) => proteinPerKcalOf(food) >= PROTEIN_PER_KCAL_MIN),
      Order.mapInput(byProteinPerKcal, (recent: RecentFood) => recent.food),
    ),
    isSameFood,
  ).slice(0, SUGGESTED_FOODS_COUNT);

const startsSentence = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

const inSentence = (name: string): string => {
  const second = name.charAt(1);

  return second !== "" && second === second.toLowerCase()
    ? name.charAt(0).toLowerCase() + name.slice(1)
    : name;
};

const suggestionOf = (foods: ReadonlyArray<RecentFood>, hasDinner: boolean): string | null => {
  const [first, second] = foods;

  if (first === undefined) {
    return null;
  }

  const names =
    second === undefined
      ? startsSentence(first.food.name)
      : `${startsSentence(first.food.name)} albo ${inSentence(second.food.name)}`;

  return `${names}${hasDinner ? "" : " do kolacji"} domknie dzień.`;
};

const proteinMissingHint = (
  foodDay: FoodDay,
  recentFoods: ReadonlyArray<RecentFood>,
): FoodDayHint | null => {
  if (foodDay.goal === null || foodDay.meals.length === 0) {
    return null;
  }

  const missingGrams = Math.round(foodDay.goal.targets.protein - foodDay.intake.protein);

  if (missingGrams < 1) {
    return null;
  }

  const foods = proteinRichFoods(recentFoods);

  const suggestion = suggestionOf(
    foods,
    foodDay.meals.some(({ meal }) => meal === "dinner"),
  );

  return FoodDayHint.cases.ProteinMissing.make({
    text: [`Do celu białka brakuje ${missingGrams} g.`, suggestion]
      .filter((part) => part !== null)
      .join(" "),
    missingGrams,
    foods,
  });
};

const hintOf = (foodDay: FoodDay, recentFoods: ReadonlyArray<RecentFood>): FoodDayHint | null => {
  if (foodDay.meals.length === 0 && recentFoods.length === 0) {
    return FoodDayHint.cases.FirstUse.make({ text: FIRST_USE_HINT });
  }

  if (foodDay.closedAt !== null) {
    return FoodDayHint.cases.DayClosed.make({ text: DAY_CLOSED_HINT });
  }

  if (foodDay.remaining !== null && Math.round(foodDay.remaining) < 0) {
    return FoodDayHint.cases.OverGoal.make({
      text: OVER_GOAL_HINT,
      overBy: -Math.round(foodDay.remaining),
    });
  }

  return proteinMissingHint(foodDay, recentFoods);
};

const latestOf = (moments: ReadonlyArray<DateTime.Zoned>): DateTime.Zoned | null =>
  moments.reduce<DateTime.Zoned | null>(
    (latest, moment) =>
      latest === null || DateTime.isGreaterThan(moment, latest) ? moment : latest,
    null,
  );

const userOffsetOf = (foodDay: FoodDay, recentFoods: ReadonlyArray<RecentFood>): number => {
  const known =
    lastEatenAtOf(foodDay) ?? latestOf(recentFoods.map(({ lastEatenAt }) => lastEatenAt));

  return known === null ? 0 : DateTime.zonedOffset(known);
};

const mealCutoffFor = (input: FoodDayGuidanceInput): MealCutoff | null => {
  const cutoff = mealCutoffOf(input.telemetryHistory, input.foodDay.day);

  if (cutoff === null) {
    return null;
  }

  const offset = userOffsetOf(input.foodDay, input.recentFoods);

  return new MealCutoff({
    at: DateTime.setZoneOffset(cutoff.at, offset),
    sleepOnsetAt: DateTime.setZoneOffset(cutoff.sleepOnsetAt, offset),
    label: mealCutoffLabel(cutoff, offset),
    sampleCount: cutoff.sampleCount,
  });
};

export const foodDayGuidance = (input: FoodDayGuidanceInput): FoodDayGuidance =>
  new FoodDayGuidance({
    day: input.foodDay.day,
    mealCutoff: mealCutoffFor(input),
    hint: hintOf(input.foodDay, input.recentFoods),
  });
