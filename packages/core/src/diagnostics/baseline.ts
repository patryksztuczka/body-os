import {
  BASELINE_SIGNALS,
  BASELINE_WINDOW_DAYS,
  DEFAULT_EWMA_SPAN_DAYS,
  MINIMUM_SAMPLE,
} from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  BaselineStatus,
  DiagnosticSignal,
  SignalUnit,
} from "@body-os/domain/diagnostics/diagnostics";
import type { UserId } from "@body-os/domain/identity/user";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import { DateTime } from "effect";

import { daysBetween, parseDayToUtcMillis, shiftDay } from "./day-math.ts";

const MILLISECONDS_PER_MINUTE = 60_000;

const MAX_SLEEP_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface SignalMetadata {
  readonly unit: SignalUnit;
  readonly label: string;
}

export const SIGNAL_METADATA: Readonly<Record<DiagnosticSignal, SignalMetadata>> = {
  hrv: { unit: "ms", label: "HRV nocne" },
  resting_heart_rate: { unit: "bpm", label: "Tętno spoczynkowe" },
  first_half_night_heart_rate: { unit: "bpm", label: "Tętno w 1. połowie nocy" },
  all_day_stress: { unit: "pts", label: "Stres całodobowy" },
  night_stress: { unit: "pts", label: "Stres nocny" },
  first_half_night_stress: { unit: "pts", label: "Stres w 1. połowie nocy" },
  sleep_duration: { unit: "min", label: "Czas snu" },
  sleep_midpoint: { unit: "min", label: "Środek snu" },
  skin_temperature_deviation: { unit: "°C", label: "Odchylenie temperatury skóry" },
  respiration_rate: { unit: "brpm", label: "Częstość oddechów w nocy" },
  steps: { unit: "steps", label: "Kroki" },
  training_load: { unit: "load", label: "Obciążenie treningowe" },
  social_jetlag: { unit: "min", label: "Social jetlag" },
  sleep_debt_7d: { unit: "min", label: "Dług senny (7 dni)" },
  recovery_drop_streak: { unit: "days", label: "Dni spadku regeneracji z rzędu" },
  e1rm: { unit: "kg", label: "e1RM" },
  rir: { unit: "rir", label: "RIR serii roboczych" },
  perceived_exertion: { unit: "rpe", label: "RPE treningu" },
  weight_weekly_change: { unit: "kg/week", label: "Zmiana tygodniowa trendu wagi" },
  waist_circumference: { unit: "cm", label: "Obwód talii" },
  neat_drop_percent: { unit: "%", label: "Spadek kroków (NEAT) po treningu" },
  protein_target_share: { unit: "%", label: "Białko względem celu" },
  low_protein_days: { unit: "days", label: "Pełne dni z białkiem poniżej 90% celu" },
  meal_to_sleep_gap: { unit: "min", label: "Od ostatniego posiłku do zaśnięcia" },
};

export interface TimedValue {
  readonly day: Day;
  readonly value: number;
}

export interface BaselineStats {
  readonly sampleCount: number;
  readonly minimumSample: number;
  readonly status: BaselineStatus;
  readonly mean: number | null;
  readonly standardDeviation: number | null;
}

export interface BaselineRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly signal: BaselineSignal;
  readonly windowDays: number;
  readonly minimumSample: number;
  readonly sampleCount: number;
  readonly status: BaselineStatus;
  readonly mean: number | null;
  readonly standardDeviation: number | null;
  readonly ewma: number | null;
  readonly unit: SignalUnit;
  readonly computedAt: DateTime.Utc;
}

export interface EwmaOptions {
  readonly spanDays?: number;
  readonly alpha?: number;
}

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;

  return Object.is(rounded, -0) ? 0 : rounded;
};

export const round2 = (value: number): number => roundTo(value, 2);

export const round3 = (value: number): number => roundTo(value, 3);

export const round4 = (value: number): number => roundTo(value, 4);

export const computeSleepMidpointMinutes = (
  day: Day,
  sleepOnsetAt: DateTime.Utc | null,
  wakeAt: DateTime.Utc | null,
): number | null => {
  if (sleepOnsetAt === null || wakeAt === null) {
    return null;
  }

  const onsetMs = DateTime.toEpochMillis(sleepOnsetAt);
  const wakeMs = DateTime.toEpochMillis(wakeAt);
  const durationMs = wakeMs - onsetMs;

  if (durationMs <= 0 || durationMs > MAX_SLEEP_WINDOW_MS) {
    return null;
  }

  const midpointMs = (onsetMs + wakeMs) / 2;
  const dayMidnightMs = parseDayToUtcMillis(day);

  return round2((midpointMs - dayMidnightMs) / MILLISECONDS_PER_MINUTE);
};

export const extractCoreSignalValue = (
  telemetry: DailyTelemetry,
  signal: BaselineSignal,
): number | null => {
  const core = telemetry.coreMetrics;

  switch (signal) {
    case "hrv":
      return core.hrvAverage;
    case "resting_heart_rate":
      return core.restingHeartRate;
    case "first_half_night_heart_rate":
      return core.firstHalfNightHeartRate;
    case "all_day_stress":
      return core.allDayStress;
    case "night_stress":
      return core.nightStress;
    case "first_half_night_stress":
      return core.firstHalfNightStress;
    case "sleep_duration":
      return core.sleepDurationSeconds === null ? null : round2(core.sleepDurationSeconds / 60);
    case "sleep_midpoint":
      return computeSleepMidpointMinutes(telemetry.day, core.sleepOnsetAt, core.wakeAt);
    case "skin_temperature_deviation":
      return core.skinTemperatureDeviationCelsius;
    case "respiration_rate":
      return core.respirationRate;
    case "steps":
      return core.steps;
    case "training_load":
      return core.trainingLoad;
  }
};

const deduplicateChronological = (points: ReadonlyArray<TimedValue>): ReadonlyArray<TimedValue> => {
  const byDay = new Map<Day, number>();

  for (const point of points) {
    if (Number.isFinite(point.value)) {
      byDay.set(point.day, point.value);
    }
  }

  const entries: Array<TimedValue> = [];

  for (const [day, value] of byDay.entries()) {
    entries.push({ day, value });
  }

  entries.sort((left, right) => (left.day < right.day ? -1 : left.day > right.day ? 1 : 0));

  return entries;
};

export const computeEwma = (
  points: ReadonlyArray<TimedValue>,
  options: EwmaOptions = {},
): number | null => {
  const sorted = deduplicateChronological(points);

  if (sorted.length === 0) {
    return null;
  }

  const spanDays = Math.max(1, options.spanDays ?? DEFAULT_EWMA_SPAN_DAYS);
  const rawAlpha = options.alpha ?? 2 / (spanDays + 1);
  const alpha = Math.min(1, Math.max(Number.EPSILON, rawAlpha));

  const first = sorted[0];

  if (first === undefined) {
    return null;
  }

  let ewma = first.value;
  let previousDay = first.day;

  for (let index = 1; index < sorted.length; index += 1) {
    const current = sorted[index];

    if (current === undefined) {
      continue;
    }

    const gapDays = Math.max(1, daysBetween(previousDay, current.day));
    const effectiveAlpha = 1 - (1 - alpha) ** gapDays;

    ewma = effectiveAlpha * current.value + (1 - effectiveAlpha) * ewma;
    previousDay = current.day;
  }

  return round4(ewma);
};

export const computeBaselineStats = (
  values: ReadonlyArray<number>,
  minimumSample: number = MINIMUM_SAMPLE,
): BaselineStats => {
  const finiteValues: Array<number> = [];

  for (const value of values) {
    if (Number.isFinite(value)) {
      finiteValues.push(value);
    }
  }

  const sampleCount = finiteValues.length;
  const status: BaselineStatus = sampleCount >= minimumSample ? "ready" : "insufficient_data";

  if (sampleCount === 0) {
    return {
      sampleCount: 0,
      minimumSample,
      status,
      mean: null,
      standardDeviation: null,
    };
  }

  let sum = 0;

  for (const value of finiteValues) {
    sum += value;
  }

  const mean = sum / sampleCount;

  if (sampleCount < 2) {
    return {
      sampleCount,
      minimumSample,
      status,
      mean: round4(mean),
      standardDeviation: null,
    };
  }

  let sumSquaredDiff = 0;

  for (const value of finiteValues) {
    const diff = value - mean;
    sumSquaredDiff += diff * diff;
  }

  const standardDeviation = Math.sqrt(sumSquaredDiff / (sampleCount - 1));

  return {
    sampleCount,
    minimumSample,
    status,
    mean: round4(mean),
    standardDeviation: round4(standardDeviation),
  };
};

export const computeDeviation = (
  value: number,
  baselineMean: number,
  baselineStandardDeviation: number | null,
): number | null => {
  if (!Number.isFinite(value) || !Number.isFinite(baselineMean)) {
    return null;
  }

  if (baselineStandardDeviation === null || !Number.isFinite(baselineStandardDeviation)) {
    return null;
  }

  if (baselineStandardDeviation === 0) {
    return value === baselineMean ? 0 : null;
  }

  return round3((value - baselineMean) / baselineStandardDeviation);
};

export const computeBaselinesForDay = (
  userId: UserId,
  targetDay: Day,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  computedAt: DateTime.Utc,
  options: {
    readonly windowDays?: number;
    readonly minimumSample?: number;
    readonly ewmaSpanDays?: number;
  } = {},
): ReadonlyArray<BaselineRecord> => {
  const windowDays = options.windowDays ?? BASELINE_WINDOW_DAYS;
  const minimumSample = options.minimumSample ?? MINIMUM_SAMPLE;
  const ewmaSpanDays = options.ewmaSpanDays ?? DEFAULT_EWMA_SPAN_DAYS;

  const baselineFrom = shiftDay(targetDay, -windowDays);
  const baselineTo = shiftDay(targetDay, -1);
  const ewmaFrom = shiftDay(targetDay, -(windowDays - 1));

  const byDay = new Map<Day, DailyTelemetry>();

  for (const record of telemetryHistory) {
    if (record.day >= baselineFrom && record.day <= targetDay) {
      byDay.set(record.day, record);
    }
  }

  const orderedRecords = Array.from(byDay.values()).toSorted((left, right) =>
    left.day < right.day ? -1 : left.day > right.day ? 1 : 0,
  );

  const baselines: Array<BaselineRecord> = [];

  for (const signal of BASELINE_SIGNALS) {
    const historicalValues: Array<number> = [];
    const ewmaSeries: Array<TimedValue> = [];

    for (const record of orderedRecords) {
      const extracted = extractCoreSignalValue(record, signal);

      if (extracted === null) {
        continue;
      }

      if (record.day >= baselineFrom && record.day <= baselineTo) {
        historicalValues.push(extracted);
      }

      if (record.day >= ewmaFrom && record.day <= targetDay) {
        ewmaSeries.push({ day: record.day, value: extracted });
      }
    }

    const stats = computeBaselineStats(historicalValues, minimumSample);
    const ewma = computeEwma(ewmaSeries, { spanDays: ewmaSpanDays });

    baselines.push({
      userId,
      day: targetDay,
      signal,
      windowDays,
      minimumSample,
      sampleCount: stats.sampleCount,
      status: stats.status,
      mean: stats.mean,
      standardDeviation: stats.standardDeviation,
      ewma,
      unit: SIGNAL_METADATA[signal].unit,
      computedAt,
    });
  }

  return baselines;
};
