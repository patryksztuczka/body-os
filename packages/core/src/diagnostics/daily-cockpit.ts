import type { CheckIn } from "@body-os/domain/context/check-in";
import { DAY_STRIP_DAYS, DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type {
  DayStatus,
  ExperimentDay,
  HeadlineFact,
  SignalDirection,
} from "@body-os/domain/diagnostics/daily-cockpit";
import { Pillar } from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  EvidenceItem,
  PillarAssessment,
} from "@body-os/domain/diagnostics/diagnostics";
import type { Experiment, ExperimentAdherence } from "@body-os/domain/diagnostics/experiment";
import type { UserId } from "@body-os/domain/identity/user";
import type { Activity, DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import type { DateTime } from "effect";

import { SIGNAL_METADATA, extractCoreSignalValue, round2 } from "./baseline.ts";
import type { DiagnosticsBodyInput, DiagnosticsTrainingInput } from "./cross-cutting-rules.ts";
import { daysBetween, shiftDay } from "./day-math.ts";
import type { DiagnosticsNutritionInput } from "./nutrition-rules.ts";
import { evaluateDailyDiagnostics } from "./rules.ts";
import type { EvaluatedDailyDiagnostics } from "./rules.ts";
import { formatSignedValuePl } from "./signal-values.ts";

const HEADLINE_FACTS: ReadonlyArray<{ readonly signal: BaselineSignal; readonly label: string }> = [
  { signal: "sleep_duration", label: "Sen" },
  { signal: "night_stress", label: "Stres nocny" },
  { signal: "resting_heart_rate", label: "Tętno spoczynkowe" },
];

const COMPLETENESS_SIGNALS: ReadonlyArray<BaselineSignal> = [
  "hrv",
  "resting_heart_rate",
  "night_stress",
  "sleep_duration",
  "skin_temperature_deviation",
  "respiration_rate",
];

const DAY_DEVIATION_THRESHOLD = 1;

export interface ExperimentWithAdherence {
  readonly experiment: Experiment;
  readonly adherence: ReadonlyArray<ExperimentAdherence>;
}

export interface DailyCockpitInput {
  readonly userId: UserId;
  readonly day: Day;
  readonly telemetryHistory: ReadonlyArray<DailyTelemetry>;
  readonly activities: ReadonlyArray<Activity>;
  readonly checkIns: ReadonlyArray<CheckIn>;
  readonly body?: DiagnosticsBodyInput | undefined;
  readonly training?: DiagnosticsTrainingInput | undefined;
  readonly nutrition?: DiagnosticsNutritionInput | undefined;
  readonly experiments: ReadonlyArray<ExperimentWithAdherence>;
  readonly computedAt: DateTime.Utc;
}

export const dayStripPeriod = (day: Day) => ({
  from: shiftDay(day, -(DAY_STRIP_DAYS - 1)),
  to: day,
});

export const experimentCoversDay = (experiment: Experiment, day: Day): boolean =>
  experiment.status === "active" && experiment.startDay <= day && day <= experiment.endDay;

export const directionOf = (
  delta: number | null,
  deviation: number | null,
  threshold: number,
): SignalDirection => {
  if (delta === null) {
    return "insufficient_data";
  }

  if (deviation === null) {
    return delta > 0 ? "higher" : delta < 0 ? "lower" : "typical";
  }

  return deviation >= threshold ? "higher" : deviation <= -threshold ? "lower" : "typical";
};

const headlineFactOf = (
  signal: BaselineSignal,
  label: string,
  evidence: EvidenceItem | undefined,
): HeadlineFact => {
  const value = evidence?.value ?? null;
  const baselineReady = evidence !== undefined && evidence.sampleCount >= evidence.minimumSample;
  const baselineMean = baselineReady ? evidence.baselineMean : null;
  const delta = evidence?.delta ?? null;
  const deviation = evidence?.deviation ?? null;
  const direction = directionOf(delta, deviation, DAY_DEVIATION_THRESHOLD);
  const { unit } = SIGNAL_METADATA[signal];

  const summary =
    value === null
      ? "Brak pomiaru"
      : direction === "insufficient_data"
        ? "Zbieramy Twoją normę"
        : direction === "typical"
          ? "W Twojej normie"
          : `${direction === "higher" ? "Powyżej" : "Poniżej"} normy (${formatSignedValuePl(delta ?? 0, unit)})`;

  return { signal, label, value, unit, baselineMean, delta, deviation, direction, summary };
};

export const dayCompleteness = (
  telemetry: DailyTelemetry | undefined,
  checkIn: CheckIn | undefined,
): number => {
  const presentSignals =
    telemetry === undefined
      ? 0
      : COMPLETENESS_SIGNALS.filter((signal) => extractCoreSignalValue(telemetry, signal) !== null)
          .length;

  return round2(
    (presentSignals + (checkIn === undefined ? 0 : 1)) / (COMPLETENESS_SIGNALS.length + 1),
  );
};

export type DayEvaluationInput = Omit<DailyCockpitInput, "day" | "experiments">;

export interface EvaluatedDay {
  readonly evaluated: EvaluatedDailyDiagnostics;
  readonly status: DayStatus;
}

export const evaluateDay = (input: DayEvaluationInput, day: Day): EvaluatedDay => {
  const evaluated = evaluateDailyDiagnostics({
    userId: input.userId,
    day,
    telemetryHistory: input.telemetryHistory,
    activities: input.activities,
    checkIns: input.checkIns,
    body: input.body,
    training: input.training,
    nutrition: input.nutrition,
    computedAt: input.computedAt,
  });

  const telemetry = input.telemetryHistory.find((record) => record.day === day);
  const checkIn = input.checkIns.find((entry) => entry.day === day);

  return {
    evaluated,
    status: {
      day,
      completeness: dayCompleteness(telemetry, checkIn),
      hasTelemetry: telemetry !== undefined,
      hasCheckIn: checkIn !== undefined,
      severity: telemetry === undefined ? null : evaluated.assessment.overallSeverity,
    },
  };
};

export const pillarsNotAssessedOf = (pillars: ReadonlyArray<PillarAssessment>) =>
  Pillar.literals.filter((pillar) => !pillars.some((assessed) => assessed.pillar === pillar));

const headlineOf = (evaluated: EvaluatedDailyDiagnostics, hasTelemetry: boolean): string => {
  const lead = evaluated.assessment.findings[0];

  if (lead !== undefined) {
    return lead.title;
  }

  if (!hasTelemetry) {
    return "Brak danych z zegarka";
  }

  return evaluated.baselines.some((baseline) => baseline.status === "ready")
    ? "Organizm w normie"
    : "Zbieramy Twoją normę";
};

const experimentDayOf = (entry: ExperimentWithAdherence, day: Day): ExperimentDay => ({
  experiment: entry.experiment,
  dayOfExperiment: daysBetween(entry.experiment.startDay, day) + 1,
  plannedDays: daysBetween(entry.experiment.startDay, entry.experiment.endDay) + 1,
  adherence: entry.adherence.find((logged) => logged.day === day) ?? null,
});

export const assembleDailyCockpit = (input: DailyCockpitInput): DailyCockpit => {
  const strip = dayStripPeriod(input.day);

  const dayStrip = Array.from({ length: DAY_STRIP_DAYS }, (_, index) =>
    evaluateDay(input, shiftDay(strip.from, index)),
  );

  const today = dayStrip.at(-1) ?? evaluateDay(input, input.day);
  const { assessment } = today.evaluated;
  const checkIn = input.checkIns.find((entry) => entry.day === input.day) ?? null;

  const facts = HEADLINE_FACTS.map(({ signal, label }) =>
    headlineFactOf(
      signal,
      label,
      assessment.evidence.find((item) => item.signal === signal),
    ),
  );

  return new DailyCockpit({
    day: input.day,
    overallSeverity: assessment.overallSeverity,
    headline: headlineOf(today.evaluated, today.status.hasTelemetry),
    verdict: assessment.verdict,
    facts,
    pillars: assessment.pillarStatuses,
    pillarsNotAssessed: pillarsNotAssessedOf(assessment.pillarStatuses),
    findings: assessment.findings,
    checkIn: { logged: checkIn !== null, checkIn },
    experiments: input.experiments
      .filter((entry) => experimentCoversDay(entry.experiment, input.day))
      .map((entry) => experimentDayOf(entry, input.day)),
    evidence: assessment.evidence,
    insufficientSignals: assessment.insufficientSignals,
    dayStrip: dayStrip.map((entry) => entry.status),
    computedAt: input.computedAt,
  });
};
