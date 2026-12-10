import { Schema } from "effect";

import { Tag } from "../context/check-in.ts";
import { UserId } from "../identity/user.ts";
import { Day } from "../telemetry/day.ts";

export const BASELINE_WINDOW_DAYS = 60;

export const MINIMUM_SAMPLE = 7;

export const DEFAULT_EWMA_SPAN_DAYS = 7;

export const BaselineId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("BaselineId"));

export type BaselineId = typeof BaselineId.Type;

export const DailyAssessmentId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("DailyAssessmentId"),
);

export type DailyAssessmentId = typeof DailyAssessmentId.Type;

export const DiagnosticRuleId = Schema.NonEmptyString.pipe(Schema.brand("DiagnosticRuleId"));

export type DiagnosticRuleId = typeof DiagnosticRuleId.Type;

export const DIAGNOSTIC_RULE_IDS = {
  healthEarlyInfection: DiagnosticRuleId.make("health_early_infection"),
  nocturnalRecoveryBlockage: DiagnosticRuleId.make("recovery_nocturnal_blockage"),
  circadianDrift: DiagnosticRuleId.make("well_being_circadian_drift"),
  sleepDebt: DiagnosticRuleId.make("well_being_sleep_debt"),
  nonTrainingStress: DiagnosticRuleId.make("well_being_non_training_stress"),
  trainingStressLoad: DiagnosticRuleId.make("well_being_training_stress_load"),
  lateMeal: DiagnosticRuleId.make("well_being_late_meal"),
  trainingSustainedRecoveryDrop: DiagnosticRuleId.make("training_sustained_recovery_drop"),
  trainingStrengthPlateau: DiagnosticRuleId.make("training_strength_plateau"),
  bodyCompositionTextbookCut: DiagnosticRuleId.make("body_composition_textbook_cut"),
  bodyCompositionExcessSurplus: DiagnosticRuleId.make("body_composition_excess_surplus"),
  bodyCompositionNeatCompensation: DiagnosticRuleId.make("body_composition_neat_compensation"),
  bodyCompositionLowProtein: DiagnosticRuleId.make("body_composition_low_protein"),
  bodyCompositionPaceDrift: DiagnosticRuleId.make("body_composition_pace_drift"),
} as const;

export const BASELINE_SIGNALS = [
  "hrv",
  "resting_heart_rate",
  "first_half_night_heart_rate",
  "all_day_stress",
  "night_stress",
  "first_half_night_stress",
  "sleep_duration",
  "sleep_midpoint",
  "skin_temperature_deviation",
  "respiration_rate",
  "steps",
  "training_load",
] as const;

export const BaselineSignal = Schema.Literals(BASELINE_SIGNALS);

export type BaselineSignal = typeof BaselineSignal.Type;

export const DIAGNOSTIC_SIGNALS = [
  ...BASELINE_SIGNALS,
  "social_jetlag",
  "sleep_debt_7d",
  "recovery_drop_streak",
  "e1rm",
  "rir",
  "perceived_exertion",
  "weight_weekly_change",
  "waist_circumference",
  "neat_drop_percent",
  "protein_target_share",
  "low_protein_days",
  "meal_to_sleep_gap",
] as const;

export const DiagnosticSignal = Schema.Literals(DIAGNOSTIC_SIGNALS);

export type DiagnosticSignal = typeof DiagnosticSignal.Type;

export const SignalUnit = Schema.Literals([
  "ms",
  "bpm",
  "pts",
  "min",
  "°C",
  "brpm",
  "steps",
  "load",
  "days",
  "kg",
  "kg/week",
  "cm",
  "rir",
  "rpe",
  "%",
]);

export type SignalUnit = typeof SignalUnit.Type;

export const BaselineStatus = Schema.Literals(["ready", "insufficient_data"]);

export type BaselineStatus = typeof BaselineStatus.Type;

export const Pillar = Schema.Literals(["health", "well_being", "training", "body_composition"]);

export type Pillar = typeof Pillar.Type;

export const Severity = Schema.Literals(["ok", "watch", "alert"]);

export type Severity = typeof Severity.Type;

export const EvidenceItem = Schema.Struct({
  signal: DiagnosticSignal,
  label: Schema.NonEmptyString,
  value: Schema.NullOr(Schema.Finite),
  baselineMean: Schema.NullOr(Schema.Finite),
  baselineStandardDeviation: Schema.NullOr(Schema.Finite),
  ewma: Schema.NullOr(Schema.Finite),
  deviation: Schema.NullOr(Schema.Finite),
  delta: Schema.NullOr(Schema.Finite),
  sampleCount: Schema.Int,
  minimumSample: Schema.Int,
  windowDays: Schema.Int,
  unit: SignalUnit,
});

export type EvidenceItem = typeof EvidenceItem.Type;

export const PillarAssessment = Schema.Struct({
  pillar: Pillar,
  severity: Severity,
  verdict: Schema.NonEmptyString,
  findingCount: Schema.Int,
});

export type PillarAssessment = typeof PillarAssessment.Type;

export class Baseline extends Schema.Class<Baseline, { readonly brand: unique symbol }>("Baseline")(
  {
    id: BaselineId,
    userId: UserId,
    day: Day,
    signal: BaselineSignal,
    windowDays: Schema.Int,
    minimumSample: Schema.Int,
    sampleCount: Schema.Int,
    status: BaselineStatus,
    mean: Schema.NullOr(Schema.Finite),
    standardDeviation: Schema.NullOr(Schema.Finite),
    ewma: Schema.NullOr(Schema.Finite),
    unit: SignalUnit,
    computedAt: Schema.DateTimeUtcFromString,
  },
) {}

export class Finding extends Schema.Class<Finding, { readonly brand: unique symbol }>("Finding")({
  ruleId: DiagnosticRuleId,
  pillar: Pillar,
  severity: Severity,
  title: Schema.NonEmptyString,
  verdict: Schema.NonEmptyString,
  recommendation: Schema.NullOr(Schema.NonEmptyString),
  relatedTags: Schema.Array(Tag),
  evidence: Schema.Array(EvidenceItem),
}) {}

export class DailyAssessment extends Schema.Class<
  DailyAssessment,
  { readonly brand: unique symbol }
>("DailyAssessment")({
  id: DailyAssessmentId,
  userId: UserId,
  day: Day,
  overallSeverity: Severity,
  verdict: Schema.NonEmptyString,
  pillarStatuses: Schema.Array(PillarAssessment),
  findings: Schema.Array(Finding),
  evidence: Schema.Array(EvidenceItem),
  insufficientSignals: Schema.Array(BaselineSignal),
  computedAt: Schema.DateTimeUtcFromString,
}) {}

export class RecomputeSummary extends Schema.Class<
  RecomputeSummary,
  { readonly brand: unique symbol }
>("RecomputeSummary")({
  userId: UserId,
  from: Day,
  to: Day,
  computedDays: Schema.Int,
  computedBaselines: Schema.Int,
  computedAt: Schema.DateTimeUtcFromString,
}) {}

export class NightlyRecomputeSummary extends Schema.Class<
  NightlyRecomputeSummary,
  { readonly brand: unique symbol }
>("NightlyRecomputeSummary")({
  day: Day,
  skipped: Schema.Boolean,
  processedUsers: Schema.Int,
  failedUsers: Schema.Int,
  computedAt: Schema.DateTimeUtcFromString,
}) {}
