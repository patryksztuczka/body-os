import type { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { DIAGNOSTIC_RULE_IDS, Finding } from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  EvidenceItem,
  Severity,
} from "@body-os/domain/diagnostics/diagnostics";
import {
  ENERGY_BALANCE_WINDOW_DAYS,
  KCAL_PER_KILOGRAM_OF_BODY_WEIGHT,
} from "@body-os/domain/diagnostics/energy-balance";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import type { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import type { NutritionGoal, Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import { DateTime } from "effect";

import { SIGNAL_METADATA, extractCoreSignalValue, round2 } from "./baseline.ts";
import type { BaselineRecord } from "./baseline.ts";
import { buildSignalEvidence } from "./cross-cutting-rules.ts";
import { daysBetween, shiftDay, utcDayFromDateTime } from "./day-math.ts";
import { estimatedExpenditureOf, goalProposal } from "./energy-balance.ts";
import {
  isLateMeal,
  localClockOf,
  MEAL_CUTOFF_MINUTES,
  mealCutoffOf,
  mealToSleepGap,
} from "./meal-cutoff.ts";
import type { MealToSleepGap } from "./meal-cutoff.ts";
import { formatKcalPl } from "./signal-values.ts";

export const NUTRITION_LOOKBACK_DAYS = ENERGY_BALANCE_WINDOW_DAYS;

export interface DiagnosticsNutritionInput {
  readonly foodDays: ReadonlyArray<FoodDaySummary>;
}

export const EMPTY_NUTRITION_INPUT: DiagnosticsNutritionInput = { foodDays: [] };

const LOW_PROTEIN_SHARE = 0.9;

const LOW_PROTEIN_RECENT_FULL_DAYS = 7;

const LOW_PROTEIN_MINIMUM_DAYS = 5;

const PACE_WEEKS = 3;

const DAYS_PER_WEEK = 7;

const PACE_DAYS = PACE_WEEKS * DAYS_PER_WEEK;

const PACE_MINIMUM_SPAN_DAYS = 14;

const PACE_WEIGHT_RECENCY_DAYS = 7;

const SMALLEST_PACE_KG = 0.25;

const LATE_MEAL_DEVIATION = -1;

const MINUTES_PER_HOUR = 60;

const PERCENT = 100;

const formatPolishNumber = (value: number, decimals: number): string =>
  value.toFixed(decimals).replace(".", ",");

const formatSignedPolishNumber = (value: number, decimals: number): string =>
  `${value > 0 ? "+" : ""}${formatPolishNumber(value, decimals)}`;

const formatGapPl = (minutes: number): string => {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / MINUTES_PER_HOUR);
  const rest = rounded % MINUTES_PER_HOUR;

  if (hours === 0) {
    return `${rest} min`;
  }

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

const paceLabel = (pace: Pace): string =>
  pace === 0 ? "utrzymanie wagi" : `${formatPolishNumber(pace, 2)} kg/tyg`;

const recentFullDaysWithGoal = (
  day: Day,
  foodDays: ReadonlyArray<FoodDaySummary>,
): ReadonlyArray<FoodDaySummary & { readonly goal: NutritionGoal }> =>
  foodDays
    .filter(
      (foodDay): foodDay is FoodDaySummary & { readonly goal: NutritionGoal } =>
        foodDay.full &&
        foodDay.goal !== null &&
        foodDay.day <= day &&
        foodDay.day > shiftDay(day, -NUTRITION_LOOKBACK_DAYS),
    )
    .toSorted((left, right) => right.day.localeCompare(left.day))
    .slice(0, LOW_PROTEIN_RECENT_FULL_DAYS);

export const evaluateLowProteinRule = (
  day: Day,
  nutrition: DiagnosticsNutritionInput,
): Finding | null => {
  const recent = recentFullDaysWithGoal(day, nutrition.foodDays);

  const shares = recent.map((foodDay) =>
    foodDay.goal.targets.protein === 0 ? 1 : foodDay.intake.protein / foodDay.goal.targets.protein,
  );

  const lowDays = shares.filter((share) => share < LOW_PROTEIN_SHARE).length;

  if (lowDays < LOW_PROTEIN_MINIMUM_DAYS) {
    return null;
  }

  const meanShare = round2(
    (shares.reduce((sum, share) => sum + share, 0) / shares.length) * PERCENT,
  );

  const meanProtein = Math.round(
    recent.reduce((sum, foodDay) => sum + foodDay.intake.protein, 0) / recent.length,
  );

  const meanTarget = Math.round(
    recent.reduce((sum, foodDay) => sum + foodDay.goal.targets.protein, 0) / recent.length,
  );

  const windowDays = Math.max(1, daysBetween(recent.at(-1)?.day ?? day, day) + 1);

  const evidence: ReadonlyArray<EvidenceItem> = [
    {
      signal: "protein_target_share",
      label: SIGNAL_METADATA.protein_target_share.label,
      value: meanShare,
      baselineMean: LOW_PROTEIN_SHARE * PERCENT,
      baselineStandardDeviation: null,
      ewma: null,
      deviation: null,
      delta: round2(meanShare - LOW_PROTEIN_SHARE * PERCENT),
      sampleCount: recent.length,
      minimumSample: LOW_PROTEIN_MINIMUM_DAYS,
      windowDays,
      unit: "%",
    },
    {
      signal: "low_protein_days",
      label: SIGNAL_METADATA.low_protein_days.label,
      value: lowDays,
      baselineMean: null,
      baselineStandardDeviation: null,
      ewma: null,
      deviation: null,
      delta: null,
      sampleCount: recent.length,
      minimumSample: LOW_PROTEIN_MINIMUM_DAYS,
      windowDays,
      unit: "days",
    },
  ];

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.bodyCompositionLowProtein,
    pillar: "body_composition",
    severity: "watch",
    title: "Za mało białka",
    verdict: `Białko było poniżej 90% celu w ${lowDays} z ${recent.length} ostatnich pełnych dni: średnio ${meanProtein} g wobec celu ${meanTarget} g (${Math.round(meanShare)}%).`,
    recommendation: `Dodaj porcję białka do dwóch posiłków dziennie, żeby dojść do ${meanTarget} g.`,
    relatedTags: [],
    evidence,
  });
};

interface PaceTrend {
  readonly weeklyChangeKg: number;
  readonly latestTrendKg: number;
  readonly sampleCount: number;
  readonly spanDays: number;
}

const dayOfPoint = (point: WeightTrendPoint): Day => utcDayFromDateTime(point.weighIn.takenAt);

const paceTrendOf = (day: Day, weightTrend: ReadonlyArray<WeightTrendPoint>): PaceTrend | null => {
  const windowStart = shiftDay(day, -PACE_DAYS);

  const upToDay = weightTrend
    .filter((point) => dayOfPoint(point) <= day)
    .toSorted(
      (left, right) =>
        DateTime.toEpochMillis(left.weighIn.takenAt) -
        DateTime.toEpochMillis(right.weighIn.takenAt),
    );

  const start = upToDay.findLast((point) => dayOfPoint(point) <= windowStart);
  const end = upToDay.at(-1);

  if (start === undefined || end === undefined) {
    return null;
  }

  const spanDays = daysBetween(dayOfPoint(start), dayOfPoint(end));

  if (
    spanDays < PACE_MINIMUM_SPAN_DAYS ||
    daysBetween(dayOfPoint(end), day) > PACE_WEIGHT_RECENCY_DAYS
  ) {
    return null;
  }

  return {
    weeklyChangeKg: round2(((end.trendKg - start.trendKg) * DAYS_PER_WEEK) / spanDays),
    latestTrendKg: end.trendKg,
    sampleCount: upToDay.filter((point) => dayOfPoint(point) > windowStart).length,
    spanDays,
  };
};

const paceInForce = (day: Day, foodDays: ReadonlyArray<FoodDaySummary>): NutritionGoal | null => {
  const from = shiftDay(day, -(PACE_DAYS - 1));
  const window = foodDays.filter((foodDay) => foodDay.day >= from && foodDay.day <= day);
  const goal = window.find((foodDay) => foodDay.day === day)?.goal ?? null;

  if (goal === null || goal.pace === null || window.length < PACE_DAYS) {
    return null;
  }

  return window.every((foodDay) => foodDay.goal?.pace === goal.pace) ? goal : null;
};

const proposedCalories = (
  goal: NutritionGoal,
  pace: Pace,
  trend: PaceTrend,
  energy: EnergyBalance | null,
): number => {
  const estimated = estimatedExpenditureOf(energy)?.goalProposals.find(
    (proposal) => proposal.pace === pace,
  );

  if (estimated !== undefined) {
    return estimated.calories;
  }

  const impliedExpenditure =
    goal.calories - (trend.weeklyChangeKg * KCAL_PER_KILOGRAM_OF_BODY_WEIGHT) / DAYS_PER_WEEK;

  return goalProposal(pace, impliedExpenditure, goal.proteinPerKilogram, trend.latestTrendKg)
    .calories;
};

export const evaluatePaceDriftRule = (
  day: Day,
  nutrition: DiagnosticsNutritionInput,
  weightTrend: ReadonlyArray<WeightTrendPoint>,
  energy: EnergyBalance | null,
): Finding | null => {
  const goal = paceInForce(day, nutrition.foodDays);
  const trend = paceTrendOf(day, weightTrend);

  if (goal === null || goal.pace === null || trend === null) {
    return null;
  }

  const pace = goal.pace;
  const tolerance = Math.max(Math.abs(pace), SMALLEST_PACE_KG) / 2;
  const drift = round2(trend.weeklyChangeKg - pace);

  if (Math.abs(drift) <= tolerance) {
    return null;
  }

  const calories = proposedCalories(goal, pace, trend, energy);

  if (calories === goal.calories) {
    return null;
  }

  const estimated = estimatedExpenditureOf(energy);

  const expenditure =
    estimated === null ? "" : ` Twój wydatek to około ${formatKcalPl(estimated.calories)}.`;

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.bodyCompositionPaceDrift,
    pillar: "body_composition",
    severity: "watch",
    title: "Tempo inne niż wybrane",
    verdict: `Od ${PACE_WEEKS} tygodni trend wagi zmienia się o ${formatSignedPolishNumber(trend.weeklyChangeKg, 2)} kg/tyg, a wybrane tempo to ${paceLabel(pace)}.${expenditure}`,
    recommendation: `Ustaw cel ${formatKcalPl(calories)} dziennie zamiast ${formatKcalPl(goal.calories)}, żeby wrócić do wybranego tempa.`,
    relatedTags: [],
    evidence: [
      {
        signal: "weight_weekly_change",
        label: `Zmiana tygodniowa trendu wagi (${PACE_WEEKS} tyg.) wobec wybranego tempa`,
        value: trend.weeklyChangeKg,
        baselineMean: pace,
        baselineStandardDeviation: null,
        ewma: round2(trend.latestTrendKg),
        deviation: null,
        delta: drift,
        sampleCount: trend.sampleCount,
        minimumSample: 2,
        windowDays: trend.spanDays,
        unit: "kg/week",
      },
    ],
  });
};

const isBelowBaseline = (evidence: EvidenceItem): boolean =>
  evidence.deviation !== null && evidence.deviation <= LATE_MEAL_DEVIATION;

const lateMealCauseOf = (gap: MealToSleepGap): string =>
  `posiłek o ${localClockOf(gap.lastEatenAt, DateTime.zonedOffset(gap.lastEatenAt))}, ${formatGapPl(gap.minutes)} przed snem`;

export interface LateMealOnDay {
  readonly hasFoodEntries: boolean;
  readonly cause: string | null;
}

export const lateMealBefore = (
  night: Day,
  nightTelemetry: DailyTelemetry | undefined,
  nutrition: DiagnosticsNutritionInput,
): LateMealOnDay => {
  const foodDay = nutrition.foodDays.find((entry) => entry.day === shiftDay(night, -1));
  const gap = mealToSleepGap(foodDay, nightTelemetry);

  return {
    hasFoodEntries: (foodDay?.lastEatenAt ?? null) !== null,
    cause: gap !== null && isLateMeal(gap) ? lateMealCauseOf(gap) : null,
  };
};

export const evaluateLateMealRule = (
  day: Day,
  todayTelemetry: DailyTelemetry | undefined,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
  nutrition: DiagnosticsNutritionInput,
): Finding | null => {
  const yesterday = shiftDay(day, -1);
  const foodDay = nutrition.foodDays.find((entry) => entry.day === yesterday);
  const gap = mealToSleepGap(foodDay, todayTelemetry);

  if (gap === null || !isLateMeal(gap) || todayTelemetry === undefined) {
    return null;
  }

  const hrv = buildSignalEvidence(
    "hrv",
    extractCoreSignalValue(todayTelemetry, "hrv"),
    baselines.get("hrv"),
  );

  const sleep = buildSignalEvidence(
    "sleep_duration",
    extractCoreSignalValue(todayTelemetry, "sleep_duration"),
    baselines.get("sleep_duration"),
  );

  const hrvLow = isBelowBaseline(hrv);
  const sleepLow = isBelowBaseline(sleep);

  if (!hrvLow && !sleepLow) {
    return null;
  }

  const offset = DateTime.zonedOffset(gap.lastEatenAt);
  const cutoff = mealCutoffOf(telemetryHistory, day);

  const subject =
    hrvLow && sleepLow
      ? "HRV i sen tej nocy były"
      : hrvLow
        ? "HRV tej nocy było"
        : "sen tej nocy był";

  const severity: Severity = hrvLow && sleepLow ? "alert" : "watch";

  const recommendation =
    cutoff === null
      ? "Dziś zjedz ostatni posiłek co najmniej 3 h przed snem."
      : `Dziś skończ jeść do ${localClockOf(cutoff.at, offset)}, 3 h przed Twoją zwykłą porą zaśnięcia.`;

  const gapEvidence: EvidenceItem = {
    signal: "meal_to_sleep_gap",
    label: `${SIGNAL_METADATA.meal_to_sleep_gap.label} (${yesterday})`,
    value: gap.minutes,
    baselineMean: MEAL_CUTOFF_MINUTES,
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    delta: gap.minutes - MEAL_CUTOFF_MINUTES,
    sampleCount: 1,
    minimumSample: 1,
    windowDays: 1,
    unit: "min",
  };

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.lateMeal,
    pillar: "well_being",
    severity,
    title: "Późny posiłek przed snem",
    verdict: `Ostatni posiłek wczoraj o ${localClockOf(gap.lastEatenAt, offset)} był ${formatGapPl(gap.minutes)} przed zaśnięciem, a ${subject} poniżej Twojej normy.`,
    recommendation,
    relatedTags: [],
    evidence: [gapEvidence, ...(hrvLow ? [hrv] : []), ...(sleepLow ? [sleep] : [])],
  });
};
