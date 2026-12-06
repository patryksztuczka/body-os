import type { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import {
  DEFAULT_PROTEIN_PER_KILOGRAM,
  ENERGY_BALANCE_MINIMUM_FULL_DAYS,
  ENERGY_BALANCE_MINIMUM_WEIGH_INS,
  ENERGY_BALANCE_WINDOW_DAYS,
  EnergyBalance,
  EnergyBalanceDay,
  EnergyExpenditure,
  GoalProposal,
  KCAL_PER_KILOGRAM_OF_BODY_WEIGHT,
  PACES,
  STARTING_GOAL_KCAL_PER_KILOGRAM,
} from "@body-os/domain/diagnostics/energy-balance";
import type { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { toTenths } from "@body-os/domain/nutrition/intake";
import {
  derivedTargets,
  GOAL_CALORIES_MAX,
  GOAL_CALORIES_MIN,
} from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

import { shiftDay } from "./day-math.ts";
import type { DayPeriod } from "./day-math.ts";

const EXPENDITURE_STEP = 10;

const GOAL_STEP = 50;

const DAYS_PER_WEEK = 7;

const toStep = (value: number, step: number) => Math.round(value / step) * step;

export type EstimatedExpenditure = typeof EnergyExpenditure.cases.Estimated.Type;

export const estimatedExpenditureOf = (
  energy: EnergyBalance | null,
): EstimatedExpenditure | null =>
  energy !== null && EnergyExpenditure.guards.Estimated(energy.expenditure)
    ? energy.expenditure
    : null;

export const energyBalanceWindow = (to: Day): DayPeriod => ({
  from: shiftDay(to, -(ENERGY_BALANCE_WINDOW_DAYS - 1)),
  to,
});

export const energyExpenditure = (averageIntake: number, weightTrendChangeKg: number): number =>
  averageIntake -
  (weightTrendChangeKg * KCAL_PER_KILOGRAM_OF_BODY_WEIGHT) / ENERGY_BALANCE_WINDOW_DAYS;

export const roundExpenditure = (calories: number) => toStep(calories, EXPENDITURE_STEP);

const goalCalories = (calories: number) =>
  Math.min(GOAL_CALORIES_MAX, Math.max(GOAL_CALORIES_MIN, toStep(calories, GOAL_STEP)));

const proposal = (
  pace: Pace | null,
  calories: number,
  proteinPerKilogram: number,
  weightTrendKg: number,
) => {
  const referenceWeight = toTenths(weightTrendKg);
  const rounded = goalCalories(calories);

  return new GoalProposal({
    pace,
    calories: rounded,
    proteinPerKilogram,
    referenceWeight,
    targets: derivedTargets({ calories: rounded, proteinPerKilogram, referenceWeight }),
  });
};

export const goalProposal = (
  pace: Pace,
  expenditure: number,
  proteinPerKilogram: number,
  weightTrendKg: number,
): GoalProposal =>
  proposal(
    pace,
    expenditure + (pace * KCAL_PER_KILOGRAM_OF_BODY_WEIGHT) / DAYS_PER_WEEK,
    proteinPerKilogram,
    weightTrendKg,
  );

export const startingGoal = (weightTrendKg: number, proteinPerKilogram: number): GoalProposal =>
  proposal(
    null,
    toTenths(weightTrendKg) * STARTING_GOAL_KCAL_PER_KILOGRAM,
    proteinPerKilogram,
    weightTrendKg,
  );

export interface EnergyBalanceInput {
  readonly to: Day;
  readonly foodDays: ReadonlyArray<FoodDaySummary>;
  readonly weightTrend: ReadonlyArray<WeightTrendPoint>;
}

const dayOf = (point: WeightTrendPoint) => DateTime.formatIsoDateUtc(point.weighIn.takenAt);

const weightTrendChange = (
  points: ReadonlyArray<WeightTrendPoint>,
  { from }: DayPeriod,
): number | null => {
  const end = points.at(-1);

  const start =
    points.findLast((point) => dayOf(point) < from) ?? points.find((point) => dayOf(point) >= from);

  return end === undefined || start === undefined || end === start || dayOf(end) < from
    ? null
    : end.trendKg - start.trendKg;
};

const estimated = (calories: number, proteinPerKilogram: number, weightTrendKg: number) =>
  EnergyExpenditure.cases.Estimated.make({
    calories: roundExpenditure(calories),
    goalProposals: PACES.map((pace) =>
      goalProposal(pace, calories, proteinPerKilogram, weightTrendKg),
    ),
  });

export const assembleEnergyBalance = ({
  to,
  foodDays,
  weightTrend,
}: EnergyBalanceInput): EnergyBalance => {
  const window = energyBalanceWindow(to);
  const inWindow = foodDays.filter((foodDay) => foodDay.day >= window.from && foodDay.day <= to);
  const full = inWindow.filter((foodDay) => foodDay.full);
  const upToEnd = weightTrend.filter((point) => dayOf(point) <= to);
  const weighIns = upToEnd.filter((point) => dayOf(point) >= window.from).length;
  const weightTrendKg = upToEnd.at(-1)?.trendKg ?? null;
  const changeKg = weightTrendChange(upToEnd, window);

  const averageIntake =
    full.length === 0
      ? null
      : full.reduce((total, foodDay) => total + foodDay.intake.calories, 0) / full.length;

  const proteinPerKilogram =
    inWindow.at(-1)?.goal?.proteinPerKilogram ?? DEFAULT_PROTEIN_PER_KILOGRAM;

  const sampleMet =
    full.length >= ENERGY_BALANCE_MINIMUM_FULL_DAYS && weighIns >= ENERGY_BALANCE_MINIMUM_WEIGH_INS;

  const expenditure =
    sampleMet && averageIntake !== null && changeKg !== null && weightTrendKg !== null
      ? estimated(energyExpenditure(averageIntake, changeKg), proteinPerKilogram, weightTrendKg)
      : EnergyExpenditure.cases.BelowMinimumSample.make({
          minimumFullDays: ENERGY_BALANCE_MINIMUM_FULL_DAYS,
          minimumWeighIns: ENERGY_BALANCE_MINIMUM_WEIGH_INS,
        });

  return new EnergyBalance({
    from: window.from,
    to,
    windowDays: ENERGY_BALANCE_WINDOW_DAYS,
    days: inWindow.map(
      (foodDay) =>
        new EnergyBalanceDay({
          day: foodDay.day,
          calories: foodDay.intake.calories,
          full: foodDay.full,
          goalCalories: foodDay.goal?.calories ?? null,
        }),
    ),
    fullDays: full.length,
    weighIns,
    averageIntake: averageIntake === null ? null : Math.round(averageIntake),
    weightTrendKg: weightTrendKg === null ? null : toTenths(weightTrendKg),
    weightTrendChangeKg: changeKg === null ? null : toTenths(changeKg),
    expenditure,
    startingGoal: weightTrendKg === null ? null : startingGoal(weightTrendKg, proteinPerKilogram),
  });
};
