import { BASELINE_WINDOW_DAYS } from "@body-os/domain/diagnostics/diagnostics";
import type { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import { DateTime } from "effect";

import { computeBaselineStats } from "./baseline.ts";
import type { BaselineStats } from "./baseline.ts";
import { parseDayToUtcMillis, shiftDay } from "./day-math.ts";

export const MEAL_CUTOFF_MINUTES = 180;

const MILLISECONDS_PER_MINUTE = 60_000;

const MINUTES_PER_HOUR = 60;

const MAX_ONSET_DISTANCE_MINUTES = 12 * MINUTES_PER_HOUR;

const CUTOFF_STEP_MINUTES = 5;

export const nightAfter = (day: Day): Day => shiftDay(day, 1);

export const sleepOnsetMinutes = (night: DailyTelemetry): number | null => {
  const onset = night.coreMetrics.sleepOnsetAt;

  if (onset === null) {
    return null;
  }

  const minutes =
    (DateTime.toEpochMillis(onset) - parseDayToUtcMillis(night.day)) / MILLISECONDS_PER_MINUTE;

  return Math.abs(minutes) > MAX_ONSET_DISTANCE_MINUTES ? null : minutes;
};

export const sleepOnsetBaseline = (
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  night: Day,
): BaselineStats => {
  const from = shiftDay(night, -BASELINE_WINDOW_DAYS);

  return computeBaselineStats(
    telemetryHistory.flatMap((record) => {
      const minutes = record.day >= from && record.day < night ? sleepOnsetMinutes(record) : null;

      return minutes === null ? [] : [minutes];
    }),
  );
};

export interface MealCutoffTime {
  readonly at: DateTime.Utc;
  readonly sleepOnsetAt: DateTime.Utc;
  readonly sampleCount: number;
}

export const mealCutoffOf = (
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  day: Day,
): MealCutoffTime | null => {
  const night = nightAfter(day);
  const baseline = sleepOnsetBaseline(telemetryHistory, night);

  if (baseline.status !== "ready" || baseline.mean === null) {
    return null;
  }

  const onsetMillis = parseDayToUtcMillis(night) + baseline.mean * MILLISECONDS_PER_MINUTE;
  const stepMillis = CUTOFF_STEP_MINUTES * MILLISECONDS_PER_MINUTE;

  const cutoffMillis =
    Math.round((onsetMillis - MEAL_CUTOFF_MINUTES * MILLISECONDS_PER_MINUTE) / stepMillis) *
    stepMillis;

  return {
    at: DateTime.makeUnsafe(cutoffMillis),
    sleepOnsetAt: DateTime.makeUnsafe(Math.round(onsetMillis)),
    sampleCount: baseline.sampleCount,
  };
};

export interface MealToSleepGap {
  readonly lastEatenAt: DateTime.Zoned;
  readonly sleepOnsetAt: DateTime.Utc;
  readonly minutes: number;
}

export const mealToSleepGap = (
  foodDay: FoodDaySummary | undefined,
  night: DailyTelemetry | undefined,
): MealToSleepGap | null => {
  const lastEatenAt = foodDay?.lastEatenAt ?? null;
  const sleepOnsetAt = night?.coreMetrics.sleepOnsetAt ?? null;

  if (lastEatenAt === null || sleepOnsetAt === null) {
    return null;
  }

  return {
    lastEatenAt,
    sleepOnsetAt,
    minutes: Math.round(
      (DateTime.toEpochMillis(sleepOnsetAt) - DateTime.toEpochMillis(lastEatenAt)) /
        MILLISECONDS_PER_MINUTE,
    ),
  };
};

export const isLateMeal = (gap: MealToSleepGap): boolean => gap.minutes < MEAL_CUTOFF_MINUTES;

export const localClockOf = (moment: DateTime.DateTime, offsetMillis: number): string => {
  const zoned = DateTime.setZoneOffset(moment, offsetMillis);
  const minutes = DateTime.getPart(zoned, "minute");

  return `${DateTime.getPart(zoned, "hour")}:${String(minutes).padStart(2, "0")}`;
};

export const lastMealClockOf = (gap: MealToSleepGap): string =>
  localClockOf(gap.lastEatenAt, DateTime.zonedOffset(gap.lastEatenAt));

export const formatGapPl = (minutes: number): string => {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / MINUTES_PER_HOUR);
  const rest = rounded % MINUTES_PER_HOUR;

  if (hours === 0) {
    return `${rest} min`;
  }

  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

export const mealCutoffLabel = (cutoff: MealCutoffTime, offsetMillis: number): string =>
  `Do ${localClockOf(cutoff.at, offsetMillis)} · ${MEAL_CUTOFF_MINUTES / MINUTES_PER_HOUR} h przed snem`;
