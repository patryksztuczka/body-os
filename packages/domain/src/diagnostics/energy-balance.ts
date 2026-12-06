import { Schema } from "effect";

import { DerivedTargets, Pace } from "../nutrition/nutrition-goal.ts";
import { Day } from "../telemetry/day.ts";

export const ENERGY_BALANCE_WINDOW_DAYS = 28;

export const ENERGY_BALANCE_MINIMUM_FULL_DAYS = 14;

export const ENERGY_BALANCE_MINIMUM_WEIGH_INS = 8;

export const KCAL_PER_KILOGRAM_OF_BODY_WEIGHT = 7700;

export const STARTING_GOAL_KCAL_PER_KILOGRAM = 30;

export const DEFAULT_PROTEIN_PER_KILOGRAM = 2;

export const PACES = Pace.literals;

export class EnergyBalanceDay extends Schema.Class<
  EnergyBalanceDay,
  { readonly brand: unique symbol }
>("EnergyBalanceDay")({
  day: Day,
  calories: Schema.Finite,
  full: Schema.Boolean,
  goalCalories: Schema.NullOr(Schema.Int),
}) {}

export class GoalProposal extends Schema.Class<GoalProposal, { readonly brand: unique symbol }>(
  "GoalProposal",
)({
  pace: Schema.NullOr(Pace),
  calories: Schema.Int,
  proteinPerKilogram: Schema.Finite,
  referenceWeight: Schema.Finite,
  targets: DerivedTargets,
}) {}

export const EnergyExpenditure = Schema.TaggedUnion({
  Estimated: { calories: Schema.Int, goalProposals: Schema.Array(GoalProposal) },
  BelowMinimumSample: { minimumFullDays: Schema.Int, minimumWeighIns: Schema.Int },
});

export type EnergyExpenditure = typeof EnergyExpenditure.Type;

export class EnergyBalance extends Schema.Class<EnergyBalance, { readonly brand: unique symbol }>(
  "EnergyBalance",
)({
  from: Day,
  to: Day,
  windowDays: Schema.Int,
  days: Schema.Array(EnergyBalanceDay),
  fullDays: Schema.Int,
  weighIns: Schema.Int,
  averageIntake: Schema.NullOr(Schema.Int),
  weightTrendKg: Schema.NullOr(Schema.Finite),
  weightTrendChangeKg: Schema.NullOr(Schema.Finite),
  expenditure: EnergyExpenditure,
  startingGoal: Schema.NullOr(GoalProposal),
}) {}
