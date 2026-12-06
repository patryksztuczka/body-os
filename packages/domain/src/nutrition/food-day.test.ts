import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { Day } from "../telemetry/day.ts";
import { Barcode, ProductName } from "./catalog-product.ts";
import { foodDayOf, summaryOf } from "./food-day.ts";
import { FoodEntry, FoodEntryId, LoggedServing } from "./food-entry.ts";
import { FoodReference } from "./food-reference.ts";
import type { Intake } from "./intake.ts";
import type { Meal } from "./meal.ts";
import { derivedTargets, goalInForce, NutritionGoal } from "./nutrition-goal.ts";
import type { DerivedTargets } from "./nutrition-goal.ts";
import { NutritionValues } from "./nutrition-values.ts";
import { ServingName } from "./serving.ts";

const today = Day.make("2026-12-06");

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const at = (time: string) =>
  DateTime.makeZonedUnsafe(`${today}T${time}:00+01:00`, { timeZone: WARSAW_WINTER });

const values = (calories: number, protein: number, carbohydrates: number, fat: number) =>
  new NutritionValues({
    calories,
    protein,
    carbohydrates,
    fat,
    sugars: null,
    saturatedFat: null,
    fibre: null,
    salt: null,
  });

let ids = 0;

const entry = (
  meal: Meal,
  time: string,
  name: string,
  amount: number,
  nutritionValues: NutritionValues,
  serving: LoggedServing | null = null,
) => {
  ids += 1;

  return new FoodEntry({
    id: FoodEntryId.make(`00000000-0000-4000-8000-${String(ids).padStart(12, "0")}`),
    day: today,
    meal,
    eatenAt: at(time),
    food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
    name: ProductName.make(name),
    brand: null,
    amount,
    serving,
    nutritionBasis: "g",
    nutritionValues,
  });
};

const goal = (appliesFrom: string, calories = 2350) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    pace: -0.25,
    appliesFrom: Day.make(appliesFrom),
    setAt: DateTime.makeUnsafe(`${appliesFrom}T08:00:00.000Z`),
    targets: derivedTargets({ calories, proteinPerKilogram: 2, referenceWeight: 82 }),
  });

const grams = ({ protein, fat, carbohydrates, fibre }: DerivedTargets) => [
  protein,
  fat,
  carbohydrates,
  fibre,
];

const intakeOf = (intake: Intake | undefined) =>
  intake === undefined
    ? []
    : [intake.calories, intake.protein, intake.carbohydrates, intake.fat, intake.fibre];

const a1Entries = [
  entry("lunch", "12:40", "Kurczak z ryżem i warzywami", 500, values(138, 13.24, 15, 2.6)),
  entry("breakfast", "07:55", "Skyr naturalny", 150, values(64, 12, 3.5, 0)),
  entry("breakfast", "08:00", "Płatki owsiane", 80, values(380, 13, 60, 7)),
  entry("breakfast", "07:55", "Banan", 140, values(100, 1, 23, 0.3)),
];

describe("derivedTargets", () => {
  it("rounds protein and fat to 5 g and fills the Calories left with carbohydrates", () => {
    assert.deepStrictEqual(
      grams(derivedTargets({ calories: 2350, proteinPerKilogram: 2, referenceWeight: 82 })),
      [165, 75, 255, 30],
    );
  });

  it("rounds to the nearest 5 g in both directions", () => {
    assert.deepStrictEqual(
      grams(derivedTargets({ calories: 2000, proteinPerKilogram: 1.6, referenceWeight: 71 })),
      [115, 65, 240, 30],
    );
  });

  it("never asks for negative carbohydrates", () => {
    assert.strictEqual(
      derivedTargets({ calories: 1000, proteinPerKilogram: 3, referenceWeight: 120 }).carbohydrates,
      0,
    );
  });
});

describe("goalInForce", () => {
  const goals = [goal("2026-11-01", 2600), goal("2026-12-07", 2350), goal("2026-11-20", 2450)];

  it("takes the latest goal that applies on or before the Day", () => {
    assert.strictEqual(goalInForce(goals, today)?.calories, 2450);
    assert.strictEqual(goalInForce(goals, Day.make("2026-12-07"))?.calories, 2350);
    assert.strictEqual(goalInForce(goals, Day.make("2026-11-19"))?.calories, 2600);
  });

  it("has no goal before the Starting Goal", () => {
    assert.isNull(goalInForce(goals, Day.make("2026-10-31")));
  });
});

describe("foodDayOf", () => {
  it("adds up the A1 example: 1 230 of 2 350 kcal and 96 of 165 g protein", () => {
    const day = foodDayOf({
      day: today,
      entries: a1Entries,
      goal: goal("2026-11-01"),
      closedAt: null,
    });

    assert.deepStrictEqual(
      day.meals.map(({ meal, eatenAt, intake }) => [
        meal,
        DateTime.formatIsoZoned(eatenAt),
        intake.calories,
      ]),
      [
        ["breakfast", "2026-12-06T07:55:00.000+01:00", 540],
        ["lunch", "2026-12-06T12:40:00.000+01:00", 690],
      ],
    );
    assert.strictEqual(day.intake.calories, 1230);
    assert.strictEqual(day.intake.protein, 96);
    assert.strictEqual(day.remaining, 1120);
    assert.strictEqual(day.proteinPerKilogram, 1.2);
    assert.deepStrictEqual(day.goal === null ? null : grams(day.goal.targets), [165, 75, 255, 30]);
  });

  it("orders entries in a Meal by Eaten At and keeps the order they were logged in a tie", () => {
    const day = foodDayOf({ day: today, entries: a1Entries, goal: null, closedAt: null });

    assert.deepStrictEqual(
      day.meals[0]?.entries.map(({ name }) => name),
      ["Skyr naturalny", "Banan", "Płatki owsiane"],
    );
  });

  it("goes below zero Remaining when the Day is over the goal", () => {
    const day = foodDayOf({
      day: today,
      entries: [
        ...a1Entries,
        entry("dinner", "19:30", "Pizza margherita", 520, values(250, 11, 30, 9.5)),
      ],
      goal: goal("2026-11-01"),
      closedAt: null,
    });

    assert.strictEqual(day.intake.calories, 2530);
    assert.strictEqual(day.remaining, -180);
  });

  it("rounds each entry to whole kcal and tenths of a gram, and sums the rounded values", () => {
    const twarog = values(133, 18, 3.5, 4);
    const serving = new LoggedServing({ name: ServingName.make("Opakowanie"), count: 1.5 });

    const day = foodDayOf({
      day: today,
      entries: [
        entry("dinner", "19:30", "Twaróg półtłusty", 300, twarog, serving),
        entry("dinner", "19:30", "Rzodkiewka", 33.3, values(16.4, 0.68, 3.4, 0.1)),
      ],
      goal: null,
      closedAt: null,
    });

    const [twarogEntry, rzodkiewka] = day.meals[0]?.entries ?? [];

    assert.deepStrictEqual(intakeOf(twarogEntry?.intake), [399, 54, 10.5, 12, 0]);
    assert.deepStrictEqual(intakeOf(rzodkiewka?.intake), [5, 0.2, 1.1, 0, 0]);
    assert.strictEqual(twarogEntry?.amountLabel, "1,5 opakowania · 300 g");
    assert.strictEqual(rzodkiewka?.amountLabel, "33,3 g");
    assert.deepStrictEqual(intakeOf(day.intake), [404, 54.2, 11.6, 12, 0]);
    assert.isNull(day.remaining);
    assert.isNull(day.proteinPerKilogram);
  });

  it("marks a closed Day as a Full Day in its summary", () => {
    const closedAt = DateTime.makeUnsafe("2026-12-06T21:10:00.000Z");
    const open = foodDayOf({ day: today, entries: a1Entries, goal: null, closedAt: null });
    const closed = foodDayOf({ day: today, entries: a1Entries, goal: null, closedAt });

    assert.isFalse(summaryOf(open).full);
    assert.isTrue(summaryOf(closed).full);
    assert.strictEqual(summaryOf(closed).intake.calories, 1230);
  });

  it("keeps the Eaten At of the Day's last Food Entry in the summary", () => {
    const summary = summaryOf(
      foodDayOf({ day: today, entries: a1Entries, goal: null, closedAt: null }),
    );

    const empty = summaryOf(foodDayOf({ day: today, entries: [], goal: null, closedAt: null }));

    assert.strictEqual(
      summary.lastEatenAt === null ? null : DateTime.formatIsoZoned(summary.lastEatenAt),
      DateTime.formatIsoZoned(at("12:40")),
    );
    assert.isNull(empty.lastEatenAt);
  });

  it("leaves out entries of other Days and answers an empty Day with zero Intake", () => {
    const day = foodDayOf({
      day: Day.make("2026-12-05"),
      entries: a1Entries,
      goal: goal("2026-11-01"),
      closedAt: null,
    });

    assert.deepStrictEqual(day.meals, []);
    assert.strictEqual(day.intake.calories, 0);
    assert.strictEqual(day.remaining, 2350);
  });
});
