import { EnergyExpenditure } from "@body-os/domain/diagnostics/energy-balance";
import type {
  EnergyBalance,
  EnergyBalanceDay,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import {
  derivedTargets,
  GOAL_CALORIES_MAX,
  GOAL_CALORIES_MIN,
} from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";

export const BAR_WIDTH = 9;

const FIXED_HEIGHT = { partial: 24, before: 4 } as const;

const MIN_BAR_HEIGHT = 8;

const TOP_SHARE = 0.78;

const FLOOR_SHARE = 0.7;

export type BarKind = "full" | "partial" | "before";

export type ChartBar = {
  readonly day: Day;
  readonly kind: BarKind;
  readonly x: number;
  readonly height: number;
};

export type IntakeChartGeometry = {
  readonly bars: ReadonlyArray<ChartBar>;
  readonly expenditureY: number | null;
  readonly goalY: number | null;
};

type ChartLines = {
  readonly expenditure: number | null;
  readonly goal: number | null;
};

type ChartSize = { readonly width: number; readonly height: number };

const coordinate = (value: number) => Number(value.toFixed(1));

const firstLoggedIndex = (days: ReadonlyArray<EnergyBalanceDay>) => {
  const index = days.findIndex((day) => day.full || day.calories > 0);

  return index === -1 ? days.length : index;
};

export const intakeChartGeometry = (
  days: ReadonlyArray<EnergyBalanceDay>,
  lines: ChartLines,
  { width, height }: ChartSize,
): IntakeChartGeometry => {
  const values = [
    ...days.flatMap((day) => (day.full ? [day.calories] : [])),
    ...[lines.expenditure, lines.goal].filter((value) => value !== null),
  ];

  const highest = values.length === 0 ? 0 : Math.max(...values);
  const floor = values.length === 0 ? 0 : Math.min(...values) * FLOOR_SHARE;
  const span = Math.max(highest - floor, 1);
  const top = height * TOP_SHARE;

  const heightOf = (value: number) =>
    Math.min(
      height,
      Math.max(MIN_BAR_HEIGHT, MIN_BAR_HEIGHT + ((value - floor) / span) * (top - MIN_BAR_HEIGHT)),
    );

  const step = days.length > 1 ? (width - BAR_WIDTH) / (days.length - 1) : 0;
  const started = firstLoggedIndex(days);

  const lineY = (value: number | null) =>
    value === null ? null : coordinate(height - heightOf(value));

  return {
    bars: days.map((day, index) => {
      const kind: BarKind = day.full ? "full" : index < started ? "before" : "partial";

      return {
        day: day.day,
        kind,
        x: coordinate(index * step),
        height: coordinate(kind === "full" ? heightOf(day.calories) : FIXED_HEIGHT[kind]),
      };
    }),
    expenditureY: lineY(lines.expenditure),
    goalY: lineY(lines.goal),
  };
};

export const PACE_CHOICES: ReadonlyArray<Pace> = [0, -0.25, -0.5];

export const DEFAULT_PACE: Pace = -0.25;

export const proposalFor = (
  proposals: ReadonlyArray<GoalProposal>,
  pace: Pace,
): GoalProposal | undefined => proposals.find((proposal) => proposal.pace === pace);

export const estimatedCalories = (balance: EnergyBalance): number | null =>
  EnergyExpenditure.match(balance.expenditure, {
    Estimated: ({ calories }) => calories,
    BelowMinimumSample: () => null,
  });

export const goalProposalsOf = (balance: EnergyBalance): ReadonlyArray<GoalProposal> =>
  EnergyExpenditure.match(balance.expenditure, {
    Estimated: ({ goalProposals }) => goalProposals,
    BelowMinimumSample: () => [],
  });

export const fullDaysTarget = (balance: EnergyBalance): number =>
  EnergyExpenditure.match(balance.expenditure, {
    Estimated: () => balance.windowDays,
    BelowMinimumSample: ({ minimumFullDays }) => minimumFullDays,
  });

export const GOAL_CALORIES_STEP = 50;

export const stepCalories = (calories: number, steps: number): number =>
  Math.min(
    GOAL_CALORIES_MAX,
    Math.max(
      GOAL_CALORIES_MIN,
      Math.round(calories / GOAL_CALORIES_STEP) * GOAL_CALORIES_STEP + steps * GOAL_CALORIES_STEP,
    ),
  );

export const PROTEIN_CHOICES: ReadonlyArray<number> = [1.6, 1.8, 2, 2.2];

export const proteinGrams = (
  calories: number,
  proteinPerKilogram: number,
  referenceWeight: number,
): number => derivedTargets({ calories, proteinPerKilogram, referenceWeight }).protein;

export const perKilogramText = (proteinPerKilogram: number): string =>
  proteinPerKilogram.toFixed(1).replace(".", ",");
