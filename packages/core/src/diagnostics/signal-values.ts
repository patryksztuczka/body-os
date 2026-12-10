import type { BaselineSignal, SignalUnit } from "@body-os/domain/diagnostics/diagnostics";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";

import { extractCoreSignalValue, round2 } from "./baseline.ts";
import { shiftDay } from "./day-math.ts";

const DAYTIME_SIGNALS: ReadonlySet<BaselineSignal> = new Set([
  "all_day_stress",
  "steps",
  "training_load",
]);

const UNIT_LABELS_PL: Readonly<Record<SignalUnit, string>> = {
  ms: "ms",
  bpm: "bpm",
  pts: "pkt",
  min: "min",
  "°C": "°C",
  brpm: "odd./min",
  steps: "kroków",
  load: "pkt obciążenia",
  days: "dni",
  kg: "kg",
  "kg/week": "kg/tyg",
  cm: "cm",
  rir: "RIR",
  rpe: "RPE",
  "%": "%",
};

export const telemetryDayFor = (day: Day, signal: BaselineSignal): Day =>
  DAYTIME_SIGNALS.has(signal) ? day : shiftDay(day, 1);

export const indexTelemetryByDay = (
  telemetry: ReadonlyArray<DailyTelemetry>,
): ReadonlyMap<Day, DailyTelemetry> => new Map(telemetry.map((record) => [record.day, record]));

export const signalValueAfterDay = (
  telemetryByDay: ReadonlyMap<Day, DailyTelemetry>,
  day: Day,
  signal: BaselineSignal,
): number | null => {
  const record = telemetryByDay.get(telemetryDayFor(day, signal));

  if (record === undefined) {
    return null;
  }

  const value = extractCoreSignalValue(record, signal);

  return value !== null && Number.isFinite(value) ? value : null;
};

export const meanOf = (values: ReadonlyArray<number>): number | null => {
  if (values.length === 0) {
    return null;
  }

  let sum = 0;

  for (const value of values) {
    sum += value;
  }

  return sum / values.length;
};

export interface MeanComparison {
  readonly mean: number;
  readonly reference: number;
  readonly delta: number;
  readonly percentDelta: number | null;
}

export const compareMeans = (
  values: ReadonlyArray<number>,
  referenceValues: ReadonlyArray<number>,
): MeanComparison | null => {
  const mean = meanOf(values);
  const reference = meanOf(referenceValues);

  if (mean === null || reference === null) {
    return null;
  }

  const delta = mean - reference;

  return {
    mean: round2(mean),
    reference: round2(reference),
    delta: round2(delta),
    percentDelta: reference === 0 ? null : round2((delta / Math.abs(reference)) * 100),
  };
};

export const formatDecimalPl = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;

  return (Object.is(rounded, -0) ? 0 : rounded).toString().replace(".", ",");
};

export const formatValuePl = (value: number, unit: SignalUnit): string =>
  `${formatDecimalPl(value)} ${UNIT_LABELS_PL[unit]}`;

export const formatSignedValuePl = (value: number, unit: SignalUnit): string =>
  `${value > 0 ? "+" : ""}${formatValuePl(value, unit)}`;

export const formatChangePl = (comparison: MeanComparison, unit: SignalUnit): string => {
  const absolute = formatSignedValuePl(comparison.delta, unit);

  if (comparison.percentDelta === null) {
    return absolute;
  }

  const percentSign = comparison.percentDelta > 0 ? "+" : "";

  return `${absolute}, ${percentSign}${formatDecimalPl(comparison.percentDelta)}%`;
};

const THOUSANDS = /\B(?=(\d{3})+(?!\d))/g;

export const formatKcalPl = (calories: number): string =>
  `${String(Math.round(calories)).replace(THOUSANDS, " ")} kcal`;
