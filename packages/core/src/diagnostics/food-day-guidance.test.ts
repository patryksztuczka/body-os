import {
  DAY_CLOSED_HINT,
  FIRST_USE_HINT,
  FoodDayHint,
  OVER_GOAL_HINT,
} from "@body-os/domain/diagnostics/food-day-guidance";
import { UserId } from "@body-os/domain/identity/user";
import { ProductName } from "@body-os/domain/nutrition/catalog-product";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { shiftDay } from "./day-math.ts";
import { foodDayGuidance, proteinRichFoods } from "./food-day-guidance.ts";

const today = Day.make("2026-12-06");

const HOUR = 60 * 60 * 1000;

const zoned = (iso: string, offsetHours: number) =>
  DateTime.makeZonedUnsafe(iso, { timeZone: DateTime.zoneMakeOffset(offsetHours * HOUR) });

const values = (calories: number, protein: number) =>
  new NutritionValues({
    calories,
    protein,
    carbohydrates: 10,
    fat: 5,
    sugars: null,
    saturatedFat: null,
    fibre: null,
    salt: null,
  });

const product = (index: number, name: string, nutritionValues: NutritionValues) =>
  new PersonalProduct({
    id: PersonalProductId.make(`8b0c3f0e-6f1a-4c55-9a43-${String(index).padStart(12, "0")}`),
    barcode: null,
    name: ProductName.make(name),
    brand: null,
    nutritionBasis: "g",
    nutritionValues,
    servings: [],
  });

const twarog = product(1, "Twaróg półtłusty", values(99, 18));

const skyr = product(2, "Skyr naturalny", values(63, 11));

const bread = product(3, "Chleb żytni", values(250, 8));

const recent = (food: PersonalProduct, lastEatenAt = zoned("2026-12-05T19:00:00+01:00", 1)) =>
  new RecentFood({ food, amount: 150, serving: null, lastEatenAt });

let ids = 0;

const entry = (meal: Meal, time: string, amount: number, nutritionValues: NutritionValues) => {
  ids += 1;

  return new FoodEntry({
    id: FoodEntryId.make(`00000000-0000-4000-8000-${String(ids).padStart(12, "0")}`),
    day: today,
    meal,
    eatenAt: zoned(`${today}T${time}:00+01:00`, 1),
    food: FoodReference.cases.PersonalProduct.make({ id: twarog.id }),
    name: ProductName.make("Owsianka"),
    brand: null,
    amount,
    serving: null,
    nutritionBasis: "g",
    nutritionValues,
  });
};

const goal = new NutritionGoal({
  calories: 2350,
  proteinPerKilogram: 2,
  referenceWeight: 82,
  pace: -0.25,
  appliesFrom: Day.make("2026-11-01"),
  setAt: DateTime.makeUnsafe("2026-11-01T08:00:00.000Z"),
  targets: derivedTargets({ calories: 2350, proteinPerKilogram: 2, referenceWeight: 82 }),
});

const breakfastAndLunch = [
  entry("breakfast", "08:00", 200, values(400, 25.5)),
  entry("lunch", "13:00", 300, values(300, 15)),
];

const foodDay = (
  entries: ReadonlyArray<FoodEntry>,
  closedAt: DateTime.Utc | null = null,
  dayGoal: NutritionGoal | null = goal,
) => foodDayOf({ day: today, entries, goal: dayGoal, closedAt });

const night = (nightDay: Day, onset: string) =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("33333333-3333-4333-8333-333333333333"),
    userId: UserId.make("user-alice"),
    day: nightDay,
    sourceProvider: "garmin",
    syncedAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
    payloadHash: null,
    coreMetrics: {
      hrvAverage: null,
      hrvSamples: [],
      restingHeartRate: null,
      firstHalfNightHeartRate: null,
      allDayStress: null,
      nightStress: null,
      firstHalfNightStress: null,
      sleepDurationSeconds: null,
      sleepOnsetAt: DateTime.makeUnsafe(onset),
      wakeAt: null,
      skinTemperatureDeviationCelsius: null,
      respirationRate: null,
      steps: null,
      trainingLoad: null,
    },
    secondaryMetrics: {
      deepSleepSeconds: null,
      lightSleepSeconds: null,
      remSleepSeconds: null,
      awakeSleepSeconds: null,
      bodyBatteryHigh: null,
      bodyBatteryLow: null,
      bodyBatteryCharged: null,
      bodyBatteryDrained: null,
      sleepScore: null,
      activeKilocalories: null,
      moderateIntensityMinutes: null,
      vigorousIntensityMinutes: null,
      highStressSeconds: null,
      sleepAwakeCount: null,
    },
  });

const nightsFallingAsleepAt = (count: number, time: string) =>
  Array.from({ length: count }, (_, index) => {
    const nightDay = shiftDay(today, -index);

    return night(nightDay, `${shiftDay(nightDay, -1)}T${time}.000Z`);
  });

const hintOf = (guidance: ReturnType<typeof foodDayGuidance>) => {
  assert.isNotNull(guidance.hint);

  return guidance.hint;
};

describe("Food Day Guidance", () => {
  it("names the missing protein and the two Recent Foods with the most protein per kcal", () => {
    const guidance = foodDayGuidance({
      foodDay: foodDay(breakfastAndLunch),
      recentFoods: [recent(bread), recent(skyr), recent(twarog), recent(skyr)],
      telemetryHistory: [],
    });

    const hint = hintOf(guidance);

    assert.isTrue(FoodDayHint.guards.ProteinMissing(hint));
    assert.strictEqual(
      hint.text,
      "Do celu białka brakuje 69 g. Twaróg półtłusty albo skyr naturalny do kolacji domknie dzień.",
    );
    assert.deepStrictEqual(
      FoodDayHint.guards.ProteinMissing(hint) ? hint.foods.map(({ food }) => food.name) : [],
      ["Twaróg półtłusty", "Skyr naturalny"],
    );
    assert.strictEqual(FoodDayHint.guards.ProteinMissing(hint) ? hint.missingGrams : 0, 69);
  });

  it("leaves out the dinner once a dinner is logged and names no food without a protein-rich one", () => {
    const withDinner = foodDayGuidance({
      foodDay: foodDay([...breakfastAndLunch, entry("dinner", "19:00", 100, values(100, 9))]),
      recentFoods: [recent(twarog), recent(skyr)],
      telemetryHistory: [],
    });

    const withoutProteinRichFood = foodDayGuidance({
      foodDay: foodDay(breakfastAndLunch),
      recentFoods: [recent(bread)],
      telemetryHistory: [],
    });

    assert.strictEqual(
      hintOf(withDinner).text,
      "Do celu białka brakuje 60 g. Twaróg półtłusty albo skyr naturalny domknie dzień.",
    );
    assert.strictEqual(hintOf(withoutProteinRichFood).text, "Do celu białka brakuje 69 g.");
  });

  it("says one Day does not change the Pace once the Intake is over the goal", () => {
    const hint = hintOf(
      foodDayGuidance({
        foodDay: foodDay([...breakfastAndLunch, entry("dinner", "19:00", 200, values(400, 10))]),
        recentFoods: [recent(twarog)],
        telemetryHistory: [],
      }),
    );

    assert.isTrue(FoodDayHint.guards.OverGoal(hint));
    assert.strictEqual(hint.text, OVER_GOAL_HINT);
    assert.strictEqual(FoodDayHint.guards.OverGoal(hint) ? hint.overBy : 0, 150);
  });

  it("says the Day counts towards the Expenditure once it is a Full Day, even over the goal", () => {
    const hint = hintOf(
      foodDayGuidance({
        foodDay: foodDay(
          [...breakfastAndLunch, entry("dinner", "19:00", 200, values(400, 10))],
          DateTime.makeUnsafe("2026-12-06T21:00:00.000Z"),
        ),
        recentFoods: [recent(twarog)],
        telemetryHistory: [],
      }),
    );

    assert.isTrue(FoodDayHint.guards.DayClosed(hint));
    assert.strictEqual(hint.text, DAY_CLOSED_HINT);
  });

  it("asks for one meal when the User has never logged food", () => {
    const hint = hintOf(
      foodDayGuidance({ foodDay: foodDay([], null, null), recentFoods: [], telemetryHistory: [] }),
    );

    assert.isTrue(FoodDayHint.guards.FirstUse(hint));
    assert.strictEqual(hint.text, FIRST_USE_HINT);
  });

  it("gives no hint before the first meal of a Day or once protein reaches the target", () => {
    const beforeFirstMeal = foodDayGuidance({
      foodDay: foodDay([]),
      recentFoods: [recent(twarog)],
      telemetryHistory: [],
    });

    const proteinReached = foodDayGuidance({
      foodDay: foodDay([...breakfastAndLunch, entry("dinner", "19:00", 100, values(300, 70))]),
      recentFoods: [recent(twarog)],
      telemetryHistory: [],
    });

    assert.isNull(beforeFirstMeal.hint);
    assert.isNull(proteinReached.hint);
  });

  it("puts the Meal Cutoff 3 h before the usual sleep onset, in the offset of the User's food log", () => {
    const telemetryHistory = nightsFallingAsleepAt(10, "22:10:00");

    const fromToday = foodDayGuidance({
      foodDay: foodDay(breakfastAndLunch),
      recentFoods: [],
      telemetryHistory,
    });

    const fromRecentFoods = foodDayGuidance({
      foodDay: foodDay([]),
      recentFoods: [recent(twarog, zoned("2026-07-05T19:00:00+02:00", 2))],
      telemetryHistory,
    });

    assert.isNotNull(fromToday.mealCutoff);
    assert.strictEqual(fromToday.mealCutoff.label, "Do 20:10 · 3 h przed snem");
    assert.strictEqual(
      DateTime.formatIsoZoned(fromToday.mealCutoff.at),
      "2026-12-06T20:10:00.000+01:00",
    );
    assert.strictEqual(fromToday.mealCutoff.sampleCount, 10);
    assert.strictEqual(fromRecentFoods.mealCutoff?.label, "Do 21:10 · 3 h przed snem");
  });

  it("has no Meal Cutoff until 7 Nights with a sleep onset are synced", () => {
    const guidance = foodDayGuidance({
      foodDay: foodDay(breakfastAndLunch),
      recentFoods: [],
      telemetryHistory: nightsFallingAsleepAt(6, "22:10:00"),
    });

    assert.isNull(guidance.mealCutoff);
  });

  it("suggests each Recent Food once, at least 0.05 g of protein per kcal", () => {
    assert.deepStrictEqual(
      proteinRichFoods([recent(skyr), recent(bread), recent(skyr)]).map(({ food }) => food.name),
      ["Skyr naturalny"],
    );
  });
});
