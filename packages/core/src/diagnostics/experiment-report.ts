import { BASELINE_WINDOW_DAYS, MINIMUM_SAMPLE } from "@body-os/domain/diagnostics/diagnostics";
import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import { ExperimentPeriodInvalidError } from "@body-os/domain/diagnostics/diagnostics.errors";
import {
  EXPERIMENT_MAX_DAYS,
  EXPERIMENT_MIN_DAYS,
  ExperimentReport,
} from "@body-os/domain/diagnostics/experiment";
import type {
  AdherenceSummary,
  Experiment,
  ExperimentAdherence,
  ExperimentSignalOutcome,
  ExperimentStatus,
} from "@body-os/domain/diagnostics/experiment";
import type { DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import { Result } from "effect";

import { SIGNAL_METADATA, round2 } from "./baseline.ts";
import { daysBetween, enumeratePeriod, shiftDay, utcDayFromDateTime } from "./day-math.ts";
import type { DayPeriod } from "./day-math.ts";
import {
  compareMeans,
  formatChangePl,
  formatDecimalPl,
  formatValuePl,
  indexTelemetryByDay,
  signalValueAfterDay,
} from "./signal-values.ts";

export const validateExperimentPeriod = (
  startDay: Day,
  endDay: Day,
): Result.Result<DayPeriod, ExperimentPeriodInvalidError> => {
  const plannedDays = daysBetween(startDay, endDay) + 1;

  return plannedDays >= EXPERIMENT_MIN_DAYS && plannedDays <= EXPERIMENT_MAX_DAYS
    ? Result.succeed({ from: startDay, to: endDay })
    : Result.fail(
        new ExperimentPeriodInvalidError({
          startDay,
          endDay,
          minimumDays: EXPERIMENT_MIN_DAYS,
          maximumDays: EXPERIMENT_MAX_DAYS,
        }),
      );
};

export const experimentBaselinePeriod = (
  experiment: Experiment,
  baselineWindowDays: number = BASELINE_WINDOW_DAYS,
): DayPeriod => ({
  from: shiftDay(experiment.startDay, -baselineWindowDays),
  to: shiftDay(experiment.startDay, -1),
});

const earliest = (days: ReadonlyArray<Day>): Day =>
  days.reduce((first, day) => (day < first ? day : first));

export const experimentEvaluatedTo = (experiment: Experiment, today: Day): Day | null => {
  const endedOn = experiment.status === "active" ? [] : [utcDayFromDateTime(experiment.updatedAt)];
  const evaluatedTo = earliest([experiment.endDay, today, ...endedOn]);

  return evaluatedTo < experiment.startDay ? null : evaluatedTo;
};

export interface ExperimentReportInput {
  readonly experiment: Experiment;
  readonly telemetry: ReadonlyArray<DailyTelemetry>;
  readonly adherence: ReadonlyArray<ExperimentAdherence>;
  readonly today: Day;
  readonly baselineWindowDays?: number;
  readonly minimumSample?: number;
}

const STATUS_PL: Readonly<Record<ExperimentStatus, string>> = {
  active: "trwa",
  completed: "zakończony",
  cancelled: "przerwany",
};

const valuesOver = (
  telemetryByDay: ReadonlyMap<Day, DailyTelemetry>,
  days: ReadonlyArray<Day>,
  signal: BaselineSignal,
): ReadonlyArray<number> =>
  days.flatMap((day) => {
    const value = signalValueAfterDay(telemetryByDay, day, signal);

    return value === null ? [] : [value];
  });

const outcomeFor = (
  signal: BaselineSignal,
  baselineValues: ReadonlyArray<number>,
  experimentValues: ReadonlyArray<number>,
  adheredValues: ReadonlyArray<number>,
  minimumSample: number,
): ExperimentSignalOutcome => {
  const { label, unit } = SIGNAL_METADATA[signal];
  const baselineN = baselineValues.length;
  const experimentN = experimentValues.length;
  const adheredN = adheredValues.length;
  const comparison = compareMeans(experimentValues, baselineValues);

  const counts = {
    signal,
    label,
    unit,
    baselineN,
    experimentN,
    adheredN,
    minimumRequired: minimumSample,
  };

  if (baselineN < minimumSample || experimentN < minimumSample || comparison === null) {
    return {
      ...counts,
      status: "insufficient_sample",
      baselineMean: null,
      experimentMean: null,
      delta: null,
      percentDelta: null,
      adheredMean: null,
      adheredDelta: null,
      adheredPercentDelta: null,
      summary: `${label}: za mało danych, by ocenić zmianę (dni przed eksperymentem: ${baselineN}, w trakcie: ${experimentN}; potrzeba co najmniej ${minimumSample} po każdej stronie).`,
    };
  }

  const adhered = adheredN >= minimumSample ? compareMeans(adheredValues, baselineValues) : null;
  const change = comparison.delta === 0 ? "bez zmiany" : formatChangePl(comparison, unit);

  const adheredSummary =
    adhered === null
      ? ""
      : ` W dni z trzymaniem się planu: średnio ${formatValuePl(adhered.mean, unit)} (${adhered.delta === 0 ? "bez zmiany" : formatChangePl(adhered, unit)}; dni: ${adheredN}).`;

  return {
    ...counts,
    status: "ready",
    baselineMean: comparison.reference,
    experimentMean: comparison.mean,
    delta: comparison.delta,
    percentDelta: comparison.percentDelta,
    adheredMean: adhered?.mean ?? null,
    adheredDelta: adhered?.delta ?? null,
    adheredPercentDelta: adhered?.percentDelta ?? null,
    summary: `${label}: średnio ${formatValuePl(comparison.mean, unit)} w trakcie eksperymentu wobec ${formatValuePl(comparison.reference, unit)} przed nim (${change}; dni w trakcie: ${experimentN}, przed: ${baselineN}).${adheredSummary}`,
  };
};

const summarizeAdherence = (
  experiment: Experiment,
  evaluatedDays: ReadonlyArray<Day>,
  adherence: ReadonlyArray<ExperimentAdherence>,
): AdherenceSummary => {
  const evaluated: ReadonlySet<Day> = new Set(evaluatedDays);
  const logged = adherence.filter((entry) => evaluated.has(entry.day));
  const adheredDays = logged.filter((entry) => entry.adhered).length;

  return {
    plannedDays: daysBetween(experiment.startDay, experiment.endDay) + 1,
    elapsedDays: evaluatedDays.length,
    loggedDays: logged.length,
    adheredDays,
    adherenceRate: logged.length === 0 ? null : round2((adheredDays / logged.length) * 100),
  };
};

const reportSummary = (
  experiment: Experiment,
  adherence: AdherenceSummary,
  signals: ReadonlyArray<ExperimentSignalOutcome>,
): string => {
  const heading = `Eksperyment „${experiment.intervention}” ${STATUS_PL[experiment.status]}`;

  if (adherence.elapsedDays === 0) {
    return `${heading}, ale jego okres zaczyna się ${experiment.startDay}: nie ma jeszcze czego oceniać.`;
  }

  const kept =
    adherence.adherenceRate === null
      ? "Trzymanie się planu: brak wpisów."
      : `Trzymanie się planu: ${adherence.adheredDays} z ${adherence.loggedDays} zapisanych dni (${formatDecimalPl(adherence.adherenceRate)}%).`;

  const missing = signals.filter((signal) => signal.status === "insufficient_sample");

  const verdict =
    missing.length === 0
      ? "Każdy sygnał ma wystarczającą próbę, liczby poniżej można porównywać."
      : `Za mało danych, by ocenić: ${missing.map((signal) => signal.label).join(", ")}.`;

  return `${heading}: dzień ${adherence.elapsedDays} z ${adherence.plannedDays}. ${kept} ${verdict}`;
};

export const computeExperimentReport = (input: ExperimentReportInput): ExperimentReport => {
  const { experiment } = input;
  const minimumSample = input.minimumSample ?? MINIMUM_SAMPLE;
  const baselinePeriod = experimentBaselinePeriod(experiment, input.baselineWindowDays);
  const evaluatedTo = experimentEvaluatedTo(experiment, input.today);
  const telemetryByDay = indexTelemetryByDay(input.telemetry);
  const baselineDays = enumeratePeriod(baselinePeriod);

  const evaluatedDays =
    evaluatedTo === null ? [] : enumeratePeriod({ from: experiment.startDay, to: evaluatedTo });

  const adheredDaySet: ReadonlySet<Day> = new Set(
    input.adherence.flatMap((entry) => (entry.adhered ? [entry.day] : [])),
  );

  const adheredDays = evaluatedDays.filter((day) => adheredDaySet.has(day));

  const signals = experiment.targetSignals.map((signal) =>
    outcomeFor(
      signal,
      valuesOver(telemetryByDay, baselineDays, signal),
      valuesOver(telemetryByDay, evaluatedDays, signal),
      valuesOver(telemetryByDay, adheredDays, signal),
      minimumSample,
    ),
  );

  const adherence = summarizeAdherence(experiment, evaluatedDays, input.adherence);

  return new ExperimentReport({
    experiment,
    baselineFrom: baselinePeriod.from,
    baselineTo: baselinePeriod.to,
    evaluatedFrom: experiment.startDay,
    evaluatedTo,
    minimumRequired: minimumSample,
    minimumSampleMet: signals.every((signal) => signal.status === "ready"),
    adherence,
    signals,
    summary: reportSummary(experiment, adherence, signals),
  });
};
