import { AdherenceNote, ExperimentAdherence } from "@body-os/domain/diagnostics/experiment";
import type { Experiment, FoodIntervention } from "@body-os/domain/diagnostics/experiment";
import type { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import type { DateTime } from "effect";

import { enumeratePeriod } from "./day-math.ts";
import {
  formatGapPl,
  isLateMeal,
  lastMealClockOf,
  mealToSleepGap,
  nightAfter,
} from "./meal-cutoff.ts";

export interface FoodAdherenceInput {
  readonly experiment: Experiment;
  readonly logged: ReadonlyArray<ExperimentAdherence>;
  readonly foodDays: ReadonlyArray<FoodDaySummary>;
  readonly telemetry: ReadonlyArray<DailyTelemetry>;
  readonly computedAt: DateTime.Utc;
}

interface DayVerdict {
  readonly adhered: boolean;
  readonly note: string;
}

interface DayEvidence {
  readonly foodDay: FoodDaySummary | undefined;
  readonly night: DailyTelemetry | undefined;
}

const mealCutoffVerdict = ({ foodDay, night }: DayEvidence): DayVerdict | null => {
  const gap = mealToSleepGap(foodDay, night);

  if (gap === null) {
    return null;
  }

  return {
    adhered: !isLateMeal(gap),
    note: `Ostatni posiłek o ${lastMealClockOf(gap)}, ${formatGapPl(gap.minutes)} przed snem.`,
  };
};

const proteinTargetVerdict = ({ foodDay }: DayEvidence): DayVerdict | null => {
  if (foodDay === undefined || !foodDay.full || foodDay.goal === null) {
    return null;
  }

  const protein = Math.round(foodDay.intake.protein);
  const target = foodDay.goal.targets.protein;

  return {
    adhered: foodDay.intake.protein >= target,
    note: `Białko ${protein} g przy celu ${target} g.`,
  };
};

const VERDICTS: Readonly<Record<FoodIntervention, (evidence: DayEvidence) => DayVerdict | null>> = {
  meal_cutoff: mealCutoffVerdict,
  protein_target: proteinTargetVerdict,
};

export const foodAdherenceDays = (experiment: Experiment): ReadonlyArray<Day> =>
  enumeratePeriod({ from: experiment.startDay, to: experiment.endDay });

export const adherenceOf = (input: FoodAdherenceInput): ReadonlyArray<ExperimentAdherence> => {
  const { experiment, logged, computedAt } = input;

  if (experiment.foodIntervention === null) {
    return logged;
  }

  const verdictOf = VERDICTS[experiment.foodIntervention];
  const foodDays = new Map(input.foodDays.map((foodDay) => [foodDay.day, foodDay]));
  const nights = new Map(input.telemetry.map((record) => [record.day, record]));
  const loggedByDay = new Map(logged.map((adherence) => [adherence.day, adherence]));

  return foodAdherenceDays(experiment).flatMap((day) => {
    const verdict = verdictOf({ foodDay: foodDays.get(day), night: nights.get(nightAfter(day)) });

    if (verdict === null) {
      const fallback = loggedByDay.get(day);

      return fallback === undefined ? [] : [fallback];
    }

    return [
      new ExperimentAdherence({
        experimentId: experiment.id,
        day,
        adhered: verdict.adhered,
        note: AdherenceNote.make(verdict.note),
        source: "computed",
        createdAt: computedAt,
        updatedAt: computedAt,
      }),
    ];
  });
};
