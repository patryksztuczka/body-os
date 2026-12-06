import { Schema } from "effect";

import { Tag } from "../context/check-in.ts";
import { Day } from "../telemetry/day.ts";
import { ExerciseId, ExerciseName } from "../training/exercise.ts";
import { Completeness, DayStatus, SignalDirection } from "./daily-cockpit.ts";
import {
  BaselineSignal,
  DiagnosticRuleId,
  Finding,
  Pillar,
  PillarAssessment,
  Severity,
  SignalUnit,
} from "./diagnostics.ts";
import { ExperimentReport } from "./experiment.ts";
import { TagCorrelation } from "./tag-correlation.ts";

export const PERIOD_DIAGNOSIS_DEFAULT_DAYS = 14;

export const PERIOD_DIAGNOSIS_MAX_DAYS = 366;

export const SignalTrend = Schema.Struct({
  signal: BaselineSignal,
  label: Schema.NonEmptyString,
  unit: SignalUnit,
  sampleCount: Schema.Int,
  latestDay: Schema.NullOr(Day),
  latestValue: Schema.NullOr(Schema.Finite),
  periodMean: Schema.NullOr(Schema.Finite),
  ewma: Schema.NullOr(Schema.Finite),
  baselineMean: Schema.NullOr(Schema.Finite),
  baselineStandardDeviation: Schema.NullOr(Schema.Finite),
  baselineSampleCount: Schema.Int,
  minimumSample: Schema.Int,
  windowDays: Schema.Int,
  delta: Schema.NullOr(Schema.Finite),
  deviation: Schema.NullOr(Schema.Finite),
  direction: SignalDirection,
  summary: Schema.NonEmptyString,
});

export type SignalTrend = typeof SignalTrend.Type;

export const PeriodFinding = Schema.Struct({
  ruleId: DiagnosticRuleId,
  pillar: Pillar,
  severity: Severity,
  title: Schema.NonEmptyString,
  days: Schema.Array(Day),
  latest: Finding,
});

export type PeriodFinding = typeof PeriodFinding.Type;

export const TagSampleProgress = Schema.Struct({
  tag: Tag,
  nWith: Schema.Int,
  nWithout: Schema.Int,
});

export type TagSampleProgress = typeof TagSampleProgress.Type;

export const PeriodTagCorrelations = Schema.Struct({
  minimumRequired: Schema.Int,
  confirmed: Schema.Array(TagCorrelation),
  collecting: Schema.Array(TagSampleProgress),
});

export type PeriodTagCorrelations = typeof PeriodTagCorrelations.Type;

export const TagCount = Schema.Struct({ tag: Tag, days: Schema.Int });

export type TagCount = typeof TagCount.Type;

export const PeriodContext = Schema.Struct({
  checkInDays: Schema.Int,
  coverage: Completeness,
  topTags: Schema.Array(TagCount),
  averageEnergy: Schema.NullOr(Schema.Finite),
  energyDays: Schema.Int,
  averageSoreness: Schema.NullOr(Schema.Finite),
  sorenessDays: Schema.Int,
});

export type PeriodContext = typeof PeriodContext.Type;

export const PeriodBodySummary = Schema.Struct({
  weighInCount: Schema.Int,
  latestWeightTrendKg: Schema.NullOr(Schema.Finite),
  weeklyChangeKg: Schema.NullOr(Schema.Finite),
  waistMeasurementCount: Schema.Int,
  latestWaistCm: Schema.NullOr(Schema.Finite),
  waistDeltaCm: Schema.NullOr(Schema.Finite),
});

export type PeriodBodySummary = typeof PeriodBodySummary.Type;

export const PeriodExerciseProgress = Schema.Struct({
  exerciseId: ExerciseId,
  exerciseName: ExerciseName,
  sessionCount: Schema.Int,
  latestE1rm: Schema.NullOr(Schema.Finite),
  e1rmDelta: Schema.NullOr(Schema.Finite),
  averageRir: Schema.NullOr(Schema.Finite),
});

export type PeriodExerciseProgress = typeof PeriodExerciseProgress.Type;

export const PeriodTrainingSummary = Schema.Struct({
  strengthSessionCount: Schema.Int,
  workingSetCount: Schema.Int,
  exercises: Schema.Array(PeriodExerciseProgress),
});

export type PeriodTrainingSummary = typeof PeriodTrainingSummary.Type;

export class PeriodDiagnosis extends Schema.Class<
  PeriodDiagnosis,
  { readonly brand: unique symbol }
>("PeriodDiagnosis")({
  from: Day,
  to: Day,
  days: Schema.Int,
  telemetryDays: Schema.Int,
  overallSeverity: Severity,
  verdict: Schema.NonEmptyString,
  pillars: Schema.Array(PillarAssessment),
  pillarsNotAssessed: Schema.Array(Pillar),
  dayStatuses: Schema.Array(DayStatus),
  trends: Schema.Array(SignalTrend),
  findings: Schema.Array(PeriodFinding),
  tagCorrelations: PeriodTagCorrelations,
  context: PeriodContext,
  body: PeriodBodySummary,
  training: PeriodTrainingSummary,
  experiments: Schema.Array(ExperimentReport),
  computedAt: Schema.DateTimeUtcFromString,
}) {}
