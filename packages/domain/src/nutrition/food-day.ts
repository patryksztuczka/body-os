import { Array as Arr, DateTime, Order, Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { amountLabel } from "./amount-label.ts";
import { EatenAt, FoodEntry, foodEntryFields } from "./food-entry.ts";
import { addIntakes, Intake, intakeOf, toTenths } from "./intake.ts";
import { Meal, MEALS } from "./meal.ts";
import { NutritionGoal } from "./nutrition-goal.ts";

export const FOOD_DAYS_RANGE_MAX_DAYS = 366;

export class FoodDayEntry extends Schema.Class<
  FoodDayEntry,
  { readonly foodDayEntry: unique symbol }
>("FoodDayEntry")({
  ...FoodEntry.fields,
  intake: Intake,
  amountLabel: Schema.String,
}) {}

export class FoodDayMeal extends Schema.Class<FoodDayMeal, { readonly brand: unique symbol }>(
  "FoodDayMeal",
)({
  meal: Meal,
  eatenAt: EatenAt,
  intake: Intake,
  entries: Schema.Array(FoodDayEntry),
}) {}

export class FoodDay extends Schema.Class<FoodDay, { readonly brand: unique symbol }>("FoodDay")({
  day: Day,
  goal: Schema.NullOr(NutritionGoal),
  intake: Intake,
  remaining: Schema.NullOr(Schema.Finite),
  proteinPerKilogram: Schema.NullOr(Schema.Finite),
  closedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  meals: Schema.Array(FoodDayMeal),
}) {}

export class FoodDaySummary extends Schema.Class<FoodDaySummary, { readonly brand: unique symbol }>(
  "FoodDaySummary",
)({
  day: Day,
  intake: Intake,
  full: Schema.Boolean,
  goal: Schema.NullOr(NutritionGoal),
  lastEatenAt: Schema.NullOr(EatenAt),
}) {}

export class DayClosure extends Schema.Class<DayClosure, { readonly brand: unique symbol }>(
  "DayClosure",
)({
  day: Day,
  closedAt: Schema.DateTimeUtcFromString,
}) {}

export interface FoodDayParts {
  readonly day: Day;
  readonly entries: ReadonlyArray<FoodEntry>;
  readonly goal: NutritionGoal | null;
  readonly closedAt: DateTime.Utc | null;
}

const byEatenAt = Order.mapInput(
  DateTime.Order,
  (eaten: { readonly eatenAt: DateTime.Zoned }) => eaten.eatenAt,
);

const dayEntryOf = (entry: FoodEntry) =>
  new FoodDayEntry({
    ...foodEntryFields(entry),
    intake: intakeOf(entry.amount, entry.nutritionValues),
    amountLabel: amountLabel(entry.amount, entry.serving, entry.nutritionBasis),
  });

const mealsOf = (entries: ReadonlyArray<FoodEntry>): ReadonlyArray<FoodDayMeal> =>
  Arr.sort(
    MEALS.flatMap((meal) => {
      const mealEntries = Arr.sort(
        entries.filter((entry) => entry.meal === meal),
        byEatenAt,
      ).map(dayEntryOf);

      const first = mealEntries[0];

      return first === undefined
        ? []
        : [
            new FoodDayMeal({
              meal,
              eatenAt: first.eatenAt,
              intake: addIntakes(mealEntries.map(({ intake }) => intake)),
              entries: mealEntries,
            }),
          ];
    }),
    byEatenAt,
  );

export const foodDayOf = ({ day, entries, goal, closedAt }: FoodDayParts): FoodDay => {
  const meals = mealsOf(entries.filter((entry) => entry.day === day));
  const intake = addIntakes(meals.map((meal) => meal.intake));

  return new FoodDay({
    day,
    goal,
    intake,
    remaining: goal === null ? null : goal.calories - intake.calories,
    proteinPerKilogram: goal === null ? null : toTenths(intake.protein / goal.referenceWeight),
    closedAt,
    meals,
  });
};

export const entriesOf = (foodDay: FoodDay): ReadonlyArray<FoodEntry> =>
  foodDay.meals.flatMap((meal) =>
    meal.entries.map(
      (entry) =>
        new FoodEntry({
          id: entry.id,
          day: entry.day,
          meal: entry.meal,
          eatenAt: entry.eatenAt,
          food: entry.food,
          name: entry.name,
          brand: entry.brand,
          amount: entry.amount,
          serving: entry.serving,
          nutritionBasis: entry.nutritionBasis,
          nutritionValues: entry.nutritionValues,
        }),
    ),
  );

export const lastEatenAtOf = (foodDay: FoodDay): DateTime.Zoned | null =>
  foodDay.meals
    .flatMap((meal) => meal.entries)
    .reduce<DateTime.Zoned | null>(
      (latest, { eatenAt }) =>
        latest === null || DateTime.isGreaterThan(eatenAt, latest) ? eatenAt : latest,
      null,
    );

export const summaryOf = (foodDay: FoodDay): FoodDaySummary =>
  new FoodDaySummary({
    day: foodDay.day,
    intake: foodDay.intake,
    full: foodDay.closedAt !== null,
    goal: foodDay.goal,
    lastEatenAt: lastEatenAtOf(foodDay),
  });
