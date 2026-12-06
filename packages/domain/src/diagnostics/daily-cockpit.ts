import { Schema } from "effect";

import { CheckIn } from "../context/check-in.ts";
import { Day } from "../telemetry/day.ts";
import {
  BaselineSignal,
  EvidenceItem,
  Finding,
  Pillar,
  PillarAssessment,
  Severity,
  SignalUnit,
} from "./diagnostics.ts";
import { Experiment, ExperimentAdherence } from "./experiment.ts";

export const DAY_STRIP_DAYS = 7;

export const SignalDirection = Schema.Literals(["lower", "typical", "higher", "insufficient_data"]);

export type SignalDirection = typeof SignalDirection.Type;

export const Completeness = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

export const HeadlineFact = Schema.Struct({
  signal: BaselineSignal,
  label: Schema.NonEmptyString,
  value: Schema.NullOr(Schema.Finite),
  unit: SignalUnit,
  baselineMean: Schema.NullOr(Schema.Finite),
  delta: Schema.NullOr(Schema.Finite),
  deviation: Schema.NullOr(Schema.Finite),
  direction: SignalDirection,
  summary: Schema.NonEmptyString,
});

export type HeadlineFact = typeof HeadlineFact.Type;

export const CheckInStatus = Schema.Struct({
  logged: Schema.Boolean,
  checkIn: Schema.NullOr(CheckIn),
});

export type CheckInStatus = typeof CheckInStatus.Type;

export const ExperimentDay = Schema.Struct({
  experiment: Experiment,
  dayOfExperiment: Schema.Int,
  plannedDays: Schema.Int,
  adherence: Schema.NullOr(ExperimentAdherence),
});

export type ExperimentDay = typeof ExperimentDay.Type;

export const DayStatus = Schema.Struct({
  day: Day,
  completeness: Completeness,
  hasTelemetry: Schema.Boolean,
  hasCheckIn: Schema.Boolean,
  severity: Schema.NullOr(Severity),
});

export type DayStatus = typeof DayStatus.Type;

export class DailyCockpit extends Schema.Class<DailyCockpit, { readonly brand: unique symbol }>(
  "DailyCockpit",
)({
  day: Day,
  overallSeverity: Severity,
  headline: Schema.NonEmptyString,
  verdict: Schema.NonEmptyString,
  facts: Schema.Array(HeadlineFact),
  pillars: Schema.Array(PillarAssessment),
  pillarsNotAssessed: Schema.Array(Pillar),
  findings: Schema.Array(Finding),
  checkIn: CheckInStatus,
  experiments: Schema.Array(ExperimentDay),
  evidence: Schema.Array(EvidenceItem),
  insufficientSignals: Schema.Array(BaselineSignal),
  dayStrip: Schema.Array(DayStatus),
  computedAt: Schema.DateTimeUtcFromString,
}) {}
