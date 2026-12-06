import type {
  BaselineSignal,
  DiagnosticSignal,
  SignalUnit,
} from "@body-os/domain/diagnostics/diagnostics";

import { m } from "../../paraglide/messages.js";
import { formatDecimal, formatSignedDecimal } from "../../shared/decimal.ts";

const MINUTES_PER_HOUR = 60;

const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

const MINUS = "−";

const unitMessage: Readonly<Record<SignalUnit, (inputs: { readonly value: string }) => string>> = {
  ms: m.unit_ms,
  bpm: m.unit_bpm,
  pts: m.unit_pts,
  min: m.unit_min,
  "°C": m.unit_celsius,
  brpm: m.unit_brpm,
  steps: m.unit_steps,
  load: m.unit_load,
  days: m.unit_days,
  kg: m.unit_kg,
  "kg/week": m.unit_kg_per_week,
  cm: m.unit_cm,
  rir: m.unit_rir,
  "%": m.unit_percent,
};

const fractionDigits: Readonly<Record<SignalUnit, number>> = {
  ms: 0,
  bpm: 0,
  pts: 0,
  min: 0,
  "°C": 1,
  brpm: 1,
  steps: 0,
  load: 0,
  days: 0,
  kg: 1,
  "kg/week": 2,
  cm: 1,
  rir: 1,
  "%": 1,
};

export const signalLabel: Readonly<Record<BaselineSignal, () => string>> = {
  hrv: m.signal_hrv,
  resting_heart_rate: m.signal_resting_heart_rate,
  first_half_night_heart_rate: m.signal_first_half_night_heart_rate,
  all_day_stress: m.signal_all_day_stress,
  night_stress: m.signal_night_stress,
  first_half_night_stress: m.signal_first_half_night_stress,
  sleep_duration: m.signal_sleep_duration,
  sleep_midpoint: m.signal_sleep_midpoint,
  skin_temperature_deviation: m.signal_skin_temperature_deviation,
  respiration_rate: m.signal_respiration_rate,
  steps: m.signal_steps,
  training_load: m.signal_training_load,
};

const duration = (minutes: number, signed: boolean) => {
  const total = Math.round(Math.abs(minutes));
  const sign = total === 0 ? "" : minutes < 0 ? MINUS : signed ? "+" : "";

  return total < MINUTES_PER_HOUR
    ? `${sign}${m.unit_min({ value: String(total) })}`
    : `${sign}${m.unit_hours_minutes({
        hours: String(Math.floor(total / MINUTES_PER_HOUR)),
        minutes: String(total % MINUTES_PER_HOUR),
      })}`;
};

const twoDigits = (value: number) => String(value).padStart(2, "0");

const clockTime = (minutes: number) => {
  const wrapped = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;

  return `${twoDigits(Math.floor(wrapped / MINUTES_PER_HOUR))}:${twoDigits(wrapped % MINUTES_PER_HOUR)}`;
};

export const formatSignalValue = (signal: DiagnosticSignal, value: number, unit: SignalUnit) => {
  if (signal === "sleep_midpoint") return clockTime(value);

  if (unit === "min") return duration(value, false);

  return unitMessage[unit]({ value: formatDecimal(value, fractionDigits[unit]) });
};

export const formatSignalSpread = (spread: number, unit: SignalUnit) =>
  unit === "min"
    ? duration(spread, false)
    : unitMessage[unit]({ value: formatDecimal(Math.abs(spread), fractionDigits[unit]) });

export const formatSignalChange = (delta: number, unit: SignalUnit) =>
  unit === "min"
    ? duration(delta, true)
    : unitMessage[unit]({ value: formatSignedDecimal(delta, fractionDigits[unit]) });

export const formatPercentChange = (percent: number) => formatSignedDecimal(percent, 0);

export const formatDeviation = (deviation: number) => formatSignedDecimal(deviation, 1);
