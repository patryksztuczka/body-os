import { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { EnergyExpenditure } from "@body-os/domain/diagnostics/energy-balance";
import { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { Intake } from "@body-os/domain/nutrition/intake";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { enumeratePeriod, shiftDay } from "./day-math.ts";
import {
  assembleEnergyBalance,
  energyExpenditure,
  goalProposal,
  roundExpenditure,
  startingGoal,
} from "./energy-balance.ts";

const TO = Day.make("2026-11-28");

const WINDOW = enumeratePeriod({ from: Day.make("2026-11-01"), to: TO });

const foodDay = (day: Day, calories: number, full: boolean, goal: NutritionGoal | null = null) =>
  new FoodDaySummary({
    day,
    intake: new Intake({ calories, protein: 150, carbohydrates: 250, fat: 70, fibre: 25 }),
    full,
    goal,
    lastEatenAt: null,
  });

const point = (day: string, trendKg: number) =>
  new WeightTrendPoint({
    weighIn: new WeighIn({
      takenAt: DateTime.makeUnsafe(`${day}T07:00:00.000Z`),
      weightKg: trendKg,
      source: "apple-health",
      biaReading: Option.none(),
    }),
    trendKg,
  });

const goal = new NutritionGoal({
  calories: 2400,
  proteinPerKilogram: 1.8,
  referenceWeight: 82,
  pace: null,
  appliesFrom: Day.make("2026-10-01"),
  setAt: DateTime.makeUnsafe("2026-09-30T20:00:00.000Z"),
  targets: derivedTargets({ calories: 2400, proteinPerKilogram: 1.8, referenceWeight: 82 }),
});

const foodDays = (fullDays: number, fullCalories = 2385) =>
  WINDOW.map((day, index) =>
    index < fullDays ? foodDay(day, fullCalories, true) : foodDay(day, 900, false),
  );

const weighIns = (count: number, startKg = 82.9, endKg = 82) => [
  point("2026-10-30", startKg),
  ...Array.from({ length: count }, (_, index) =>
    point(
      shiftDay(TO, -(count - 1 - index) * 3),
      count === 1 ? endKg : startKg + ((endKg - startKg) * (index + 1)) / count,
    ),
  ),
];

const caseOf = (expenditure: EnergyExpenditure) => expenditure._tag;

const estimatedOf = (expenditure: EnergyExpenditure) =>
  EnergyExpenditure.match(expenditure, {
    Estimated: (estimated) => estimated,
    BelowMinimumSample: () => null,
  });

const BELOW_MINIMUM_SAMPLE = EnergyExpenditure.cases.BelowMinimumSample.make({
  minimumFullDays: 14,
  minimumWeighIns: 8,
});

describe("energyExpenditure", () => {
  it("gives about 2 630 kcal for 2 385 kcal a day and 0.9 kg lost in 28 days", () => {
    const calories = energyExpenditure(2385, -0.9);

    assert.strictEqual(calories, 2632.5);
    assert.strictEqual(roundExpenditure(calories), 2630);
  });

  it("takes a gain off the Intake", () => {
    assert.strictEqual(energyExpenditure(2800, 0.56), 2646);
  });
});

describe("goalProposal", () => {
  it("proposes 2 350 kcal at -0.25 kg a week and the Protein Target at the Weight Trend", () => {
    const proposal = goalProposal(-0.25, 2632.5, 2, 82.04);

    assert.strictEqual(proposal.calories, 2350);
    assert.strictEqual(proposal.referenceWeight, 82);
    assert.strictEqual(proposal.targets.protein, 165);
    assert.strictEqual(goalProposal(0, 2632.5, 2, 82).calories, 2650);
    assert.strictEqual(goalProposal(-0.5, 2632.5, 2, 82).calories, 2100);
  });

  it("keeps the goal within what a Nutrition Goal accepts", () => {
    assert.strictEqual(goalProposal(-0.5, 1200, 2, 50).calories, 1000);
  });
});

describe("startingGoal", () => {
  it("suggests 2 450 kcal at 82 kg", () => {
    const suggested = startingGoal(82, 2);

    assert.strictEqual(suggested.calories, 2450);
    assert.strictEqual(suggested.pace, null);
  });
});

describe("assembleEnergyBalance", () => {
  it("estimates the E1 example from Full Days and the Weight Trend", () => {
    const balance = assembleEnergyBalance({
      to: TO,
      foodDays: foodDays(24),
      weightTrend: weighIns(9),
    });

    assert.strictEqual(balance.from, "2026-11-01");
    assert.strictEqual(balance.days.length, 28);
    assert.strictEqual(balance.fullDays, 24);
    assert.strictEqual(balance.weighIns, 9);
    assert.strictEqual(balance.averageIntake, 2385);
    assert.strictEqual(balance.weightTrendChangeKg, -0.9);
    assert.strictEqual(balance.weightTrendKg, 82);
    assert.strictEqual(balance.startingGoal?.calories, 2450);

    const estimated = estimatedOf(balance.expenditure);

    assert.strictEqual(estimated?.calories, 2630);
    assert.deepStrictEqual(
      estimated?.goalProposals.map(({ pace, calories, targets }) => [
        pace,
        calories,
        targets.protein,
      ]),
      [
        [0, 2650, 165],
        [-0.25, 2350, 165],
        [-0.5, 2100, 165],
      ],
    );
  });

  it("leaves days that are not Full Days out of the average Intake", () => {
    const balance = assembleEnergyBalance({
      to: TO,
      foodDays: foodDays(14, 2400),
      weightTrend: weighIns(8),
    });

    assert.strictEqual(balance.averageIntake, 2400);
    assert.deepStrictEqual(
      balance.days.slice(13, 15).map(({ calories, full }) => [calories, full]),
      [
        [2400, true],
        [900, false],
      ],
    );
  });

  it("needs 14 Full Days", () => {
    const below = assembleEnergyBalance({
      to: TO,
      foodDays: foodDays(13),
      weightTrend: weighIns(8),
    });

    const met = assembleEnergyBalance({ to: TO, foodDays: foodDays(14), weightTrend: weighIns(8) });

    assert.strictEqual(caseOf(below.expenditure), "BelowMinimumSample");
    assert.strictEqual(below.fullDays, 13);
    assert.strictEqual(caseOf(met.expenditure), "Estimated");
  });

  it("needs 8 Weigh-ins in the window", () => {
    const below = assembleEnergyBalance({
      to: TO,
      foodDays: foodDays(20),
      weightTrend: weighIns(7),
    });

    const met = assembleEnergyBalance({ to: TO, foodDays: foodDays(20), weightTrend: weighIns(8) });

    assert.strictEqual(below.weighIns, 7);
    assert.deepStrictEqual(below.expenditure, BELOW_MINIMUM_SAMPLE);
    assert.strictEqual(caseOf(met.expenditure), "Estimated");
  });

  it("reads the Weight Trend change from the window only and proposes the goal's protein", () => {
    const balance = assembleEnergyBalance({
      to: TO,
      foodDays: [...foodDays(14).slice(0, -1), foodDay(TO, 900, false, goal)],
      weightTrend: [...weighIns(8), point("2026-11-29", 70)],
    });

    assert.strictEqual(balance.weightTrendKg, 82);
    assert.strictEqual(balance.weightTrendChangeKg, -0.9);
    assert.strictEqual(balance.days.at(-1)?.goalCalories, 2400);
    assert.strictEqual(balance.startingGoal?.proteinPerKilogram, 1.8);
  });

  it("gives no number before the User eats or weighs anything", () => {
    const balance = assembleEnergyBalance({
      to: TO,
      foodDays: WINDOW.map((day) => foodDay(day, 0, false)),
      weightTrend: [],
    });

    assert.strictEqual(balance.averageIntake, null);
    assert.strictEqual(balance.weightTrendKg, null);
    assert.strictEqual(balance.weightTrendChangeKg, null);
    assert.strictEqual(balance.startingGoal, null);
    assert.strictEqual(caseOf(balance.expenditure), "BelowMinimumSample");
  });

  it("gives no Weight Trend change from a single Weigh-in", () => {
    const balance = assembleEnergyBalance({
      to: TO,
      foodDays: foodDays(14),
      weightTrend: [point("2026-11-20", 82)],
    });

    assert.strictEqual(balance.weightTrendKg, 82);
    assert.strictEqual(balance.weightTrendChangeKg, null);
  });
});
