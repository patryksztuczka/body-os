import { BASELINE_WINDOW_DAYS, MINIMUM_SAMPLE } from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  EvidenceItem,
  SignalUnit,
} from "@body-os/domain/diagnostics/diagnostics";
import { Day } from "@body-os/domain/telemetry/day";
import type { MetricSeries, MetricSeriesDay } from "@body-os/domain/telemetry/telemetry";
import { DateTime } from "effect";

import { m } from "../../paraglide/messages.js";
import { isUnfavorable } from "../../shared/charts/index.ts";
import type {
  BandBounds,
  TimelinePoint,
  TimelineTick,
  UnfavorableDirection,
} from "../../shared/charts/index.ts";
import { formatDecimal, formatSignedDecimal } from "../../shared/decimal.ts";
import { formatSignalChange, formatSignalValue, signalLabel } from "../diagnostics/index.ts";

export const METRIC_HISTORY_RANGES = [14, 30, 60, 90] as const;

export type MetricHistoryRange = (typeof METRIC_HISTORY_RANGES)[number];

export const SPARKLINE_DAYS = 14;

export const SERIES_LOOKBACK_DAYS = 150;

export const TODAY_METRIC_ORDER: ReadonlyArray<BaselineSignal> = [
  "hrv",
  "resting_heart_rate",
  "sleep_duration",
  "night_stress",
  "first_half_night_heart_rate",
  "skin_temperature_deviation",
  "respiration_rate",
];

const MS_PER_MINUTE = 60_000;

const MAX_SLEEP_WINDOW_MS = 24 * 60 * 60 * 1000;

const MONTHS_SHORT = [
  "sty",
  "lut",
  "mar",
  "kwi",
  "maj",
  "cze",
  "lip",
  "sie",
  "wrz",
  "paź",
  "lis",
  "gru",
] as const;

const MONTHS_GENITIVE = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
] as const;

const WEEKDAYS_SHORT = ["niedz.", "pon.", "wt.", "śr.", "czw.", "pt.", "sob."] as const;

export type DayParts = {
  readonly year: number;
  readonly month: number;
  readonly date: number;
};

export const parseDayParts = (day: Day): DayParts => {
  const [y, mo, d] = day.split("-").map(Number);

  return { year: y ?? 2026, month: mo ?? 1, date: d ?? 1 };
};

export const dayToUtcMs = (day: Day): number => {
  const { year, month, date } = parseDayParts(day);

  return Date.UTC(year, month - 1, date);
};

export const shiftCalendarDay = (day: Day, deltaDays: number): Day =>
  Day.make(
    DateTime.makeUnsafe(dayToUtcMs(day)).pipe(
      DateTime.add({ days: deltaDays }),
      DateTime.formatIsoDateUtc,
    ),
  );

export const formatDayShortMonth = (day: Day): string => {
  const { month, date } = parseDayParts(day);

  return `${String(date)} ${MONTHS_SHORT[month - 1] ?? ""}`;
};

export const formatDayGenitive = (day: Day): string => {
  const { month, date } = parseDayParts(day);

  return `${String(date)} ${MONTHS_GENITIVE[month - 1] ?? ""}`;
};

export const formatNightRowDate = (day: Day, today: Day): string => {
  if (day === today) return m.today_history_today();

  const weekday =
    WEEKDAYS_SHORT[DateTime.getPartUtc(DateTime.makeUnsafe(dayToUtcMs(day)), "weekDay")] ?? "";

  return `${weekday}, ${formatDayGenitive(day)}`;
};

export const formatScrubDate = (day: Day): string => {
  const weekday =
    WEEKDAYS_SHORT[DateTime.getPartUtc(DateTime.makeUnsafe(dayToUtcMs(day)), "weekDay")] ?? "";

  return `${weekday}, ${formatDayShortMonth(day)}`;
};

export const metricDisplayName = (signal: BaselineSignal): string => {
  switch (signal) {
    case "hrv":
      return m.signal_hrv_night();
    case "sleep_duration":
      return m.signal_sleep_short();
    case "respiration_rate":
      return m.signal_respiration_short();
    default:
      return signalLabel[signal]();
  }
};

export const signalUnitFor = (signal: BaselineSignal): SignalUnit => {
  switch (signal) {
    case "hrv":
      return "ms";
    case "resting_heart_rate":
    case "first_half_night_heart_rate":
      return "bpm";
    case "all_day_stress":
    case "night_stress":
    case "first_half_night_stress":
      return "pts";
    case "sleep_duration":
    case "sleep_midpoint":
      return "min";
    case "skin_temperature_deviation":
      return "°C";
    case "respiration_rate":
      return "brpm";
    case "steps":
      return "steps";
    case "training_load":
      return "load";
  }
};

export const signalUnfavorableDirection = (signal: BaselineSignal): UnfavorableDirection => {
  switch (signal) {
    case "hrv":
    case "sleep_duration":
      return "low";
    case "resting_heart_rate":
    case "first_half_night_heart_rate":
    case "all_day_stress":
    case "night_stress":
    case "first_half_night_stress":
    case "respiration_rate":
      return "high";
    case "skin_temperature_deviation":
    case "sleep_midpoint":
      return "both";
    case "steps":
    case "training_load":
      return "none";
  }
};

export const isBaselineSignal = (signal: string): signal is BaselineSignal => signal in signalLabel;

export const extractMetricValue = (
  record: MetricSeriesDay,
  signal: BaselineSignal,
): number | null => {
  const { core } = record;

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
      return core.sleepDurationSeconds === null
        ? null
        : Math.round((core.sleepDurationSeconds / 60) * 100) / 100;
    case "sleep_midpoint": {
      if (core.sleepOnsetAt === null || core.wakeAt === null) return null;

      const onsetMs = DateTime.toEpochMillis(core.sleepOnsetAt);
      const wakeMs = DateTime.toEpochMillis(core.wakeAt);
      const durationMs = wakeMs - onsetMs;

      if (durationMs <= 0 || durationMs > MAX_SLEEP_WINDOW_MS) return null;

      return (
        Math.round((((onsetMs + wakeMs) / 2 - dayToUtcMs(record.day)) / MS_PER_MINUTE) * 100) / 100
      );
    }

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

const unitSuffix = (unit: SignalUnit): string => {
  switch (unit) {
    case "ms":
      return "ms";
    case "bpm":
      return "bpm";
    case "pts":
      return "pkt";
    case "°C":
      return "°C";
    case "brpm":
      return "/min";
    case "steps":
      return "kroków";
    case "load":
      return "pkt";
    case "min":
      return "min";
    default:
      return unit;
  }
};

const digitsFor = (unit: SignalUnit): number => (unit === "°C" || unit === "brpm" ? 1 : 0);

const formatDurationClock = (minutes: number): string => {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = String(total % 60).padStart(2, "0");

  return `${String(hours)}:${mins}`;
};

export type FormattedMetricParts =
  | { readonly kind: "scalar"; readonly number: string; readonly unit: string }
  | { readonly kind: "duration"; readonly hours: string; readonly minutes: string };

export const formatMetricParts = (
  signal: BaselineSignal,
  value: number,
  unit: SignalUnit,
): FormattedMetricParts => {
  if (signal === "sleep_duration") {
    const total = Math.max(0, Math.round(value));

    return {
      kind: "duration",
      hours: String(Math.floor(total / 60)),
      minutes: String(total % 60),
    };
  }

  if (signal === "sleep_midpoint") {
    return { kind: "scalar", number: formatSignalValue(signal, value, unit), unit: "" };
  }

  const number =
    unit === "°C" ? formatSignedDecimal(value, 1) : formatDecimal(value, digitsFor(unit));

  return { kind: "scalar", number, unit: unitSuffix(unit) };
};

export const formatCompactValue = (
  signal: BaselineSignal,
  value: number,
  unit: SignalUnit,
): string => {
  if (signal === "sleep_duration") return formatDurationClock(value);

  if (signal === "sleep_midpoint") return formatSignalValue(signal, value, unit);

  return unit === "°C" ? formatSignedDecimal(value, 1) : formatDecimal(value, digitsFor(unit));
};

export const normBoundsOf = (
  item: Pick<
    EvidenceItem,
    "baselineMean" | "baselineStandardDeviation" | "sampleCount" | "minimumSample"
  >,
): BandBounds | null => {
  if (
    item.sampleCount < item.minimumSample ||
    item.baselineMean === null ||
    item.baselineStandardDeviation === null
  ) {
    return null;
  }

  return {
    low: item.baselineMean - item.baselineStandardDeviation,
    high: item.baselineMean + item.baselineStandardDeviation,
  };
};

export const formatNormText = (
  signal: BaselineSignal,
  unit: SignalUnit,
  norm: BandBounds | null,
  sampleCount: number,
  minimumSample: number,
): string => {
  if (norm === null) {
    if (sampleCount === 1) {
      return m.today_metrics_norm_collecting_one({ minimum: minimumSample, count: sampleCount });
    }

    if (sampleCount >= 2 && sampleCount <= 4) {
      return m.today_metrics_norm_collecting({ minimum: minimumSample, count: sampleCount });
    }

    return m.today_metrics_norm_collecting_many({ minimum: minimumSample, count: sampleCount });
  }

  const low = formatCompactValue(signal, norm.low, unit);
  const high = formatCompactValue(signal, norm.high, unit);

  if (unit === "°C") {
    return m.today_metrics_norm_range_signed({ low, high });
  }

  return m.today_metrics_norm_range({ range: `${low}–${high}` });
};

export const computeRollingBand = (
  valuesByDay: ReadonlyMap<Day, number>,
  targetDay: Day,
  windowDays: number = BASELINE_WINDOW_DAYS,
  minimumSample: number = MINIMUM_SAMPLE,
): BandBounds | null => {
  const collected: Array<number> = [];

  for (let offset = windowDays; offset >= 1; offset -= 1) {
    const value = valuesByDay.get(shiftCalendarDay(targetDay, -offset));

    if (value !== undefined && Number.isFinite(value)) collected.push(value);
  }

  if (collected.length < minimumSample) return null;

  let sum = 0;

  for (const value of collected) sum += value;

  const mean = sum / collected.length;
  let sq = 0;

  for (const value of collected) {
    const diff = value - mean;

    sq += diff * diff;
  }

  const sd = Math.sqrt(sq / (collected.length - 1));

  return { low: mean - sd, high: mean + sd };
};

export const indexSignalSeries = (
  series: MetricSeries | undefined,
  signal: BaselineSignal,
): ReadonlyMap<Day, number> => {
  const map = new Map<Day, number>();

  if (series === undefined) return map;

  for (const entry of series.days) {
    const value = extractMetricValue(entry, signal);

    if (value !== null && Number.isFinite(value)) map.set(entry.day, value);
  }

  return map;
};

export const sparklineValuesFor = (
  valuesByDay: ReadonlyMap<Day, number>,
  selectedDay: Day,
  todayOverride: number | null,
): ReadonlyArray<number | null> => {
  const values: Array<number | null> = [];

  for (let offset = SPARKLINE_DAYS - 1; offset >= 0; offset -= 1) {
    const day = shiftCalendarDay(selectedDay, -offset);

    if (offset === 0 && todayOverride !== null) {
      values.push(todayOverride);
    } else {
      values.push(valuesByDay.get(day) ?? null);
    }
  }

  return values;
};

export const lastMeasuredDayInSeries = (
  series: MetricSeries | undefined,
  beforeDay?: Day,
): Day | null => {
  if (series === undefined || series.days.length === 0) return null;

  for (let index = series.days.length - 1; index >= 0; index -= 1) {
    const entry = series.days[index];

    if (entry === undefined) continue;

    if (beforeDay !== undefined && entry.day >= beforeDay) continue;

    if (TODAY_METRIC_ORDER.some((signal) => extractMetricValue(entry, signal) !== null)) {
      return entry.day;
    }
  }

  return null;
};

export type MetricStanding = "below" | "above" | "in" | "collecting" | "missing";

export type MetricHistoryPoint = TimelinePoint & {
  readonly day: Day;
  readonly isToday: boolean;
  readonly dateLabel: string;
  readonly diffFromMean: number | null;
  readonly unfavorable: boolean;
  readonly standing: MetricStanding;
};

export type MetricHistorySummary = {
  readonly points: ReadonlyArray<MetricHistoryPoint>;
  readonly ticks: ReadonlyArray<TimelineTick>;
  readonly mean: number | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly measuredCount: number;
  readonly inNormCount: number;
  readonly latestBand: BandBounds | null;
  readonly normEdgeLabels: {
    readonly high: string;
    readonly low: string;
    readonly label: string;
  } | null;
};

const standingOf = (value: number | null, band: BandBounds | null): MetricStanding => {
  if (value === null) return "missing";

  if (band === null) return "collecting";

  if (value < band.low) return "below";

  if (value > band.high) return "above";

  return "in";
};

const RANGE_TICK_STEP: Readonly<Record<MetricHistoryRange, number>> = {
  14: 4,
  30: 7,
  60: 14,
  90: 21,
};

const buildTicks = (
  days: ReadonlyArray<Day>,
  range: MetricHistoryRange,
): ReadonlyArray<TimelineTick> => {
  const lastIndex = days.length - 1;

  if (lastIndex < 0) return [];

  const step = RANGE_TICK_STEP[range];
  const indices: Array<number> = [];

  for (let idx = lastIndex; idx >= 0; idx -= step) {
    indices.push(idx);
  }

  indices.reverse();

  let previousMonth: number | undefined;

  return indices.map((index) => {
    const day = days[index];

    if (day === undefined) return { index, label: "" };

    if (index === lastIndex) {
      return { index, label: m.today_history_tick_today(), emphasized: true };
    }

    const { month, date } = parseDayParts(day);
    const showMonth = previousMonth === undefined || previousMonth !== month;

    previousMonth = month;

    return {
      index,
      label: showMonth ? `${String(date)} ${MONTHS_SHORT[month - 1] ?? ""}` : String(date),
    };
  });
};

export const buildMetricHistory = (
  series: MetricSeries | undefined,
  signal: BaselineSignal,
  selectedDay: Day,
  range: MetricHistoryRange,
): MetricHistorySummary => {
  const valuesByDay = indexSignalSeries(series, signal);
  const direction = signalUnfavorableDirection(signal);
  const unit = signalUnitFor(signal);

  const days: Array<Day> = [];

  for (let offset = range - 1; offset >= 0; offset -= 1) {
    days.push(shiftCalendarDay(selectedDay, -offset));
  }

  const measured: Array<number> = [];

  for (const day of days) {
    const value = valuesByDay.get(day);

    if (value !== undefined) measured.push(value);
  }

  const mean =
    measured.length > 0 ? measured.reduce((acc, value) => acc + value, 0) / measured.length : null;

  const min = measured.length > 0 ? Math.min(...measured) : null;
  const max = measured.length > 0 ? Math.max(...measured) : null;

  let inNormCount = 0;

  const points: Array<MetricHistoryPoint> = days.map((day, index) => {
    const value = valuesByDay.get(day) ?? null;
    const band = computeRollingBand(valuesByDay, day);
    const standing = standingOf(value, band);

    if (standing === "in") inNormCount += 1;

    return {
      key: day,
      day,
      value,
      band,
      isToday: index === days.length - 1,
      dateLabel: formatNightRowDate(day, selectedDay),
      scrubLabel: formatScrubDate(day),
      diffFromMean: value !== null && mean !== null ? value - mean : null,
      unfavorable: value !== null && isUnfavorable(value, band, direction),
      standing,
    };
  });

  const latestBand = (() => {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const band = points[i]?.band ?? null;

      if (band !== null) return band;
    }

    return null;
  })();

  const normEdgeLabels =
    latestBand === null
      ? null
      : {
          high: formatCompactValue(signal, latestBand.high, unit),
          low: formatCompactValue(signal, latestBand.low, unit),
          label: m.today_history_norm_edge(),
        };

  return {
    points,
    ticks: buildTicks(days, range),
    mean,
    min,
    max,
    measuredCount: measured.length,
    inNormCount,
    latestBand,
    normEdgeLabels,
  };
};

export const formatHistoryDiff = (diff: number, unit: SignalUnit): string => {
  const rounded = unit === "°C" || unit === "brpm" ? Math.round(diff * 10) / 10 : Math.round(diff);

  if (rounded === 0) {
    return unit === "min"
      ? m.unit_min({ value: "0" })
      : `${formatDecimal(0, digitsFor(unit))} ${unitSuffix(unit)}`;
  }

  return formatSignalChange(rounded, unit);
};

export const formatRangeBounds = (
  signal: BaselineSignal,
  min: number,
  max: number,
  unit: SignalUnit,
): string => {
  const low = formatCompactValue(signal, min, unit);
  const high = formatCompactValue(signal, max, unit);

  if (signal === "sleep_duration" || signal === "sleep_midpoint") {
    return `${low}–${high}`;
  }

  return `${low}–${high} ${unitSuffix(unit)}`;
};

export const orderTodayEvidence = (
  evidence: ReadonlyArray<EvidenceItem>,
): ReadonlyArray<EvidenceItem> => {
  const baselineEvidence = evidence.filter((item) => isBaselineSignal(item.signal));
  const rank = new Map<string, number>(TODAY_METRIC_ORDER.map((signal, index) => [signal, index]));

  return [...baselineEvidence].sort((left, right) => {
    const leftRank = rank.get(left.signal) ?? TODAY_METRIC_ORDER.length;
    const rightRank = rank.get(right.signal) ?? TODAY_METRIC_ORDER.length;

    return leftRank - rightRank;
  });
};
