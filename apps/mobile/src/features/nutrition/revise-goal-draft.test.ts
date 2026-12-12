import {
  EnergyBalance,
  EnergyExpenditure,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  buildGoalRevisionPlan,
  initialReviseGoalDraft,
  parseGoalCalories,
  parseReferenceWeight,
  weightCalorieHint,
} from "./revise-goal-draft.ts";

const today = Day.make("2026-12-06");

const goalOf = ({
  calories,
  proteinPerKilogram = 2,
  referenceWeight = 82,
  pace = null,
}: {
  readonly calories: number;
  readonly proteinPerKilogram?: number;
  readonly referenceWeight?: number;
  readonly pace?: Pace | null;
}) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram,
    referenceWeight,
    pace,
    appliesFrom: Day.make("2026-12-01"),
    setAt: DateTime.makeUnsafe("2026-12-01T08:00:00.000Z"),
    targets: derivedTargets({ calories, proteinPerKilogram, referenceWeight }),
  });

const balanceOf = ({
  weightTrendKg,
  startingCalories,
}: {
  readonly weightTrendKg: number | null;
  readonly startingCalories: number | null;
}) =>
  new EnergyBalance({
    from: Day.make("2026-11-09"),
    to: today,
    windowDays: 28,
    days: [],
    fullDays: 5,
    weighIns: weightTrendKg === null ? 0 : 4,
    averageIntake: 2300,
    weightTrendKg,
    weightTrendChangeKg: null,
    expenditure: EnergyExpenditure.cases.BelowMinimumSample.make({
      minimumFullDays: 14,
      minimumWeighIns: 8,
    }),
    startingGoal:
      startingCalories === null
        ? null
        : new GoalProposal({
            pace: null,
            calories: startingCalories,
            proteinPerKilogram: 2,
            referenceWeight: weightTrendKg ?? 80,
            targets: derivedTargets({
              calories: startingCalories,
              proteinPerKilogram: 2,
              referenceWeight: weightTrendKg ?? 80,
            }),
          }),
  });

describe("parseReferenceWeight", () => {
  it("accepts Polish comma decimals and rounds to tenths", () => {
    expect(parseReferenceWeight("82,4")).toStrictEqual(Option.some(82.4));
    expect(parseReferenceWeight(" 82.46 ")).toStrictEqual(Option.some(82.5));
    expect(parseReferenceWeight("30")).toStrictEqual(Option.some(30));
    expect(parseReferenceWeight("300")).toStrictEqual(Option.some(300));
  });

  it("rejects out-of-range and malformed weights", () => {
    expect(parseReferenceWeight("")).toStrictEqual(Option.none());
    expect(parseReferenceWeight("29,9")).toStrictEqual(Option.none());
    expect(parseReferenceWeight("300,1")).toStrictEqual(Option.none());
    expect(parseReferenceWeight("-80")).toStrictEqual(Option.none());
    expect(parseReferenceWeight("80kg")).toStrictEqual(Option.none());
  });
});

describe("parseGoalCalories", () => {
  it("accepts integers within 1000..6000", () => {
    expect(parseGoalCalories("1000")).toStrictEqual(Option.some(1000));
    expect(parseGoalCalories(" 2175 ")).toStrictEqual(Option.some(2175));
    expect(parseGoalCalories("6000")).toStrictEqual(Option.some(6000));
  });

  it("rejects decimals, out-of-range values, and empty strings", () => {
    expect(parseGoalCalories("")).toStrictEqual(Option.none());
    expect(parseGoalCalories("999")).toStrictEqual(Option.none());
    expect(parseGoalCalories("6001")).toStrictEqual(Option.none());
    expect(parseGoalCalories("2200.5")).toStrictEqual(Option.none());
    expect(parseGoalCalories("2200,5")).toStrictEqual(Option.none());
    expect(parseGoalCalories("-2200")).toStrictEqual(Option.none());
  });
});

describe("weightCalorieHint", () => {
  it("multiplies tenths-rounded weight by 30 kcal/kg and snaps to 50 kcal steps", () => {
    expect(weightCalorieHint(82)).toBe(2450);
    expect(weightCalorieHint(73.3)).toBe(2200);
    expect(weightCalorieHint(30)).toBe(1000);
    expect(weightCalorieHint(250)).toBe(6000);
  });
});

describe("initialReviseGoalDraft", () => {
  it("prefers balance weightTrendKg over todayGoal referenceWeight and keeps exact goal calories", () => {
    const draft = initialReviseGoalDraft({
      todayGoal: goalOf({
        calories: 2175,
        proteinPerKilogram: 2.1,
        referenceWeight: 80,
        pace: -0.25,
      }),
      balance: balanceOf({ weightTrendKg: 78.44, startingCalories: 2350 }),
    });

    expect(draft).toStrictEqual({
      weightText: "78,4",
      calories: 2175,
      proteinPerKilogram: 2.1,
      pace: -0.25,
    });
  });

  it("falls back to todayGoal referenceWeight when balance has no weight trend", () => {
    const draft = initialReviseGoalDraft({
      todayGoal: goalOf({ calories: 2300, proteinPerKilogram: 1.8, referenceWeight: 74.5 }),
      balance: balanceOf({ weightTrendKg: null, startingCalories: null }),
    });

    expect(draft).toStrictEqual({
      weightText: "74,5",
      calories: 2300,
      proteinPerKilogram: 1.8,
      pace: null,
    });
  });

  it("uses balance startingGoal when todayGoal is null", () => {
    const draft = initialReviseGoalDraft({
      todayGoal: null,
      balance: balanceOf({ weightTrendKg: 82, startingCalories: 2450 }),
    });

    expect(draft).toStrictEqual({
      weightText: "82",
      calories: 2450,
      proteinPerKilogram: 2,
      pace: null,
    });
  });

  it("falls back to empty weight and 2000 kcal when both goal and balance are missing", () => {
    const draft = initialReviseGoalDraft({ todayGoal: null, balance: null });

    expect(draft).toStrictEqual({
      weightText: "",
      calories: 2000,
      proteinPerKilogram: 2,
      pace: null,
    });
  });
});

describe("buildGoalRevisionPlan", () => {
  it("skips weigh-in when rounded weight matches currentWeightTrendKg", () => {
    const plan = buildGoalRevisionPlan({
      today,
      currentWeightTrendKg: 82.44,
      weightKg: 82.4,
      calories: 2350,
      proteinPerKilogram: 2,
      pace: -0.25,
    });

    expect(plan).toStrictEqual({
      weightKg: 82.4,
      needsWeighIn: false,
      goal: {
        day: today,
        calories: 2350,
        proteinPerKilogram: 2,
        referenceWeight: 82.4,
        pace: -0.25,
        effective: "today",
      },
    });
  });

  it("requires weigh-in when weight changed from currentWeightTrendKg", () => {
    const plan = buildGoalRevisionPlan({
      today,
      currentWeightTrendKg: 82.4,
      weightKg: 81.9,
      calories: 2300,
      proteinPerKilogram: 1.8,
      pace: null,
    });

    expect(plan).toStrictEqual({
      weightKg: 81.9,
      needsWeighIn: true,
      goal: {
        day: today,
        calories: 2300,
        proteinPerKilogram: 1.8,
        referenceWeight: 81.9,
        pace: null,
        effective: "today",
      },
    });
  });

  it("requires weigh-in when there is no prior weight trend", () => {
    const plan = buildGoalRevisionPlan({
      today,
      currentWeightTrendKg: null,
      weightKg: 75.26,
      calories: 2250,
      proteinPerKilogram: 2,
      pace: 0,
    });

    expect(plan).toStrictEqual({
      weightKg: 75.3,
      needsWeighIn: true,
      goal: {
        day: today,
        calories: 2250,
        proteinPerKilogram: 2,
        referenceWeight: 75.3,
        pace: 0,
        effective: "today",
      },
    });
  });
});
