import type { NutritionGoalChange } from "@body-os/client-runtime/nutrition";
import {
  DEFAULT_PROTEIN_PER_KILOGRAM,
  STARTING_GOAL_KCAL_PER_KILOGRAM,
} from "@body-os/domain/diagnostics/energy-balance";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import { toTenths } from "@body-os/domain/nutrition/intake";
import { GoalCalories, ReferenceWeight } from "@body-os/domain/nutrition/nutrition-goal";
import type { NutritionGoal, Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { Option, Schema } from "effect";

import { decimalText, parseDecimal } from "../../shared/decimal.ts";
import { stepCalories } from "./energy-balance-view.ts";

const FALLBACK_CALORIES = 2000;

const INTEGER = /^\d+$/;

const isReferenceWeight = Schema.is(ReferenceWeight);

const isGoalCalories = Schema.is(GoalCalories);

export const parseReferenceWeight = (text: string): Option.Option<number> =>
  Option.map(Option.filter(parseDecimal(text), isReferenceWeight), toTenths);

export const parseGoalCalories = (text: string): Option.Option<number> => {
  const trimmed = text.trim();

  if (!INTEGER.test(trimmed)) return Option.none();

  const parsed = Number(trimmed);

  return isGoalCalories(parsed) ? Option.some(parsed) : Option.none();
};

export const weightCalorieHint = (weightKg: number): number =>
  stepCalories(toTenths(weightKg) * STARTING_GOAL_KCAL_PER_KILOGRAM, 0);

export type ReviseGoalDraft = {
  readonly weightText: string;
  readonly calories: number;
  readonly proteinPerKilogram: number;
  readonly pace: Pace | null;
};

export const initialReviseGoalDraft = ({
  todayGoal,
  balance,
}: {
  readonly todayGoal: NutritionGoal | null;
  readonly balance: EnergyBalance | null;
}): ReviseGoalDraft => {
  const weightKg = balance?.weightTrendKg ?? todayGoal?.referenceWeight ?? null;
  const startingCalories = balance?.startingGoal?.calories ?? null;

  const calories =
    todayGoal?.calories ??
    (startingCalories === null ? FALLBACK_CALORIES : stepCalories(startingCalories, 0));

  return {
    weightText: weightKg === null ? "" : decimalText(toTenths(weightKg)),
    calories,
    proteinPerKilogram: todayGoal?.proteinPerKilogram ?? DEFAULT_PROTEIN_PER_KILOGRAM,
    pace: todayGoal?.pace ?? null,
  };
};

export type GoalRevisionPlan = {
  readonly weightKg: number;
  readonly needsWeighIn: boolean;
  readonly goal: NutritionGoalChange;
};

export const buildGoalRevisionPlan = ({
  today,
  currentWeightTrendKg,
  weightKg,
  calories,
  proteinPerKilogram,
  pace,
}: {
  readonly today: Day;
  readonly currentWeightTrendKg: number | null;
  readonly weightKg: number;
  readonly calories: number;
  readonly proteinPerKilogram: number;
  readonly pace: Pace | null;
}): GoalRevisionPlan => {
  const roundedWeight = toTenths(weightKg);

  const needsWeighIn =
    currentWeightTrendKg === null || roundedWeight !== toTenths(currentWeightTrendKg);

  return {
    weightKg: roundedWeight,
    needsWeighIn,
    goal: {
      day: today,
      calories,
      proteinPerKilogram,
      referenceWeight: roundedWeight,
      pace,
      effective: "today",
    },
  };
};
