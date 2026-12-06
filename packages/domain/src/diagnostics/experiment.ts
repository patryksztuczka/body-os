import { Effect, Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { BaselineSignal, SignalUnit } from "./diagnostics.ts";

export const INTERVENTION_MAX_LENGTH = 120;

export const HYPOTHESIS_MAX_LENGTH = 500;

export const EXPERIMENT_NOTES_MAX_LENGTH = 1000;

export const ADHERENCE_NOTE_MAX_LENGTH = 280;

export const EXPERIMENT_MIN_DAYS = 7;

export const EXPERIMENT_MAX_DAYS = 90;

export const EXPERIMENT_MAX_TARGET_SIGNALS = 6;

export const ExperimentId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ExperimentId"));

export type ExperimentId = typeof ExperimentId.Type;

export const ExperimentStatus = Schema.Literals(["active", "completed", "cancelled"]);

export type ExperimentStatus = typeof ExperimentStatus.Type;

export const ExperimentEnding = Schema.Literals(["completed", "cancelled"]);

export type ExperimentEnding = typeof ExperimentEnding.Type;

export const FOOD_INTERVENTIONS = ["meal_cutoff", "protein_target"] as const;

export const FoodIntervention = Schema.Literals(FOOD_INTERVENTIONS);

export type FoodIntervention = typeof FoodIntervention.Type;

export const AdherenceSource = Schema.Literals(["logged", "computed"]);

export type AdherenceSource = typeof AdherenceSource.Type;

export const Intervention = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(INTERVENTION_MAX_LENGTH),
).pipe(Schema.brand("Intervention"));

export type Intervention = typeof Intervention.Type;

export const Hypothesis = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(HYPOTHESIS_MAX_LENGTH),
).pipe(Schema.brand("Hypothesis"));

export type Hypothesis = typeof Hypothesis.Type;

export const ExperimentNotes = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(EXPERIMENT_NOTES_MAX_LENGTH),
).pipe(Schema.brand("ExperimentNotes"));

export type ExperimentNotes = typeof ExperimentNotes.Type;

export const AdherenceNote = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(ADHERENCE_NOTE_MAX_LENGTH),
).pipe(Schema.brand("AdherenceNote"));

export type AdherenceNote = typeof AdherenceNote.Type;

export const TargetSignals = Schema.Array(BaselineSignal).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(EXPERIMENT_MAX_TARGET_SIGNALS),
);

export class Experiment extends Schema.Class<Experiment, { readonly brand: unique symbol }>(
  "Experiment",
)({
  id: ExperimentId,
  intervention: Intervention,
  hypothesis: Hypothesis,
  startDay: Day,
  endDay: Day,
  targetSignals: Schema.Array(BaselineSignal),
  foodIntervention: Schema.NullOr(FoodIntervention).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
    Schema.withConstructorDefault(Effect.succeed(null)),
  ),
  status: ExperimentStatus,
  notes: Schema.NullOr(ExperimentNotes),
  createdAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const NewExperiment = Schema.Struct({
  intervention: Intervention,
  hypothesis: Hypothesis,
  startDay: Day,
  endDay: Day,
  targetSignals: TargetSignals,
  foodIntervention: Schema.optional(FoodIntervention),
  notes: Schema.optional(ExperimentNotes),
});

export type NewExperiment = typeof NewExperiment.Type;

export class ExperimentAdherence extends Schema.Class<
  ExperimentAdherence,
  { readonly brand: unique symbol }
>("ExperimentAdherence")({
  experimentId: ExperimentId,
  day: Day,
  adhered: Schema.Boolean,
  note: Schema.NullOr(AdherenceNote),
  source: AdherenceSource.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed<AdherenceSource>("logged")),
    Schema.withConstructorDefault(Effect.succeed<AdherenceSource>("logged")),
  ),
  createdAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const NewAdherence = Schema.Struct({
  day: Day,
  adhered: Schema.Boolean,
  note: Schema.optional(AdherenceNote),
});

export type NewAdherence = typeof NewAdherence.Type;

export const ExperimentSignalStatus = Schema.Literals(["ready", "insufficient_sample"]);

export type ExperimentSignalStatus = typeof ExperimentSignalStatus.Type;

export const ExperimentSignalOutcome = Schema.Struct({
  signal: BaselineSignal,
  label: Schema.NonEmptyString,
  unit: SignalUnit,
  status: ExperimentSignalStatus,
  baselineN: Schema.Int,
  experimentN: Schema.Int,
  adheredN: Schema.Int,
  minimumRequired: Schema.Int,
  baselineMean: Schema.NullOr(Schema.Finite),
  experimentMean: Schema.NullOr(Schema.Finite),
  delta: Schema.NullOr(Schema.Finite),
  percentDelta: Schema.NullOr(Schema.Finite),
  adheredMean: Schema.NullOr(Schema.Finite),
  adheredDelta: Schema.NullOr(Schema.Finite),
  adheredPercentDelta: Schema.NullOr(Schema.Finite),
  summary: Schema.NonEmptyString,
});

export type ExperimentSignalOutcome = typeof ExperimentSignalOutcome.Type;

export const AdherenceSummary = Schema.Struct({
  plannedDays: Schema.Int,
  elapsedDays: Schema.Int,
  loggedDays: Schema.Int,
  adheredDays: Schema.Int,
  adherenceRate: Schema.NullOr(Schema.Finite),
});

export type AdherenceSummary = typeof AdherenceSummary.Type;

export class ExperimentReport extends Schema.Class<
  ExperimentReport,
  { readonly brand: unique symbol }
>("ExperimentReport")({
  experiment: Experiment,
  baselineFrom: Day,
  baselineTo: Day,
  evaluatedFrom: Day,
  evaluatedTo: Schema.NullOr(Day),
  minimumRequired: Schema.Int,
  minimumSampleMet: Schema.Boolean,
  adherence: AdherenceSummary,
  signals: Schema.Array(ExperimentSignalOutcome),
  summary: Schema.NonEmptyString,
}) {}
