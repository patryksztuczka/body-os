import { Schema } from "effect";

import { UserId } from "../identity/user.ts";
import { Day, isValidCalendarDay } from "./day.ts";

export { Day, isValidCalendarDay };

export const TelemetryProviderKind = Schema.Literals(["garmin", "intervals-icu"]);

export type TelemetryProviderKind = typeof TelemetryProviderKind.Type;

export const ProviderConnectionStatus = Schema.Literals(["active", "expired", "revoked"]);

export type ProviderConnectionStatus = typeof ProviderConnectionStatus.Type;

export const DayRange = Schema.Struct({
  from: Day,
  to: Day,
}).check(
  Schema.makeFilter(({ from, to }) => from <= to, {
    identifier: "OrderedDayRange",
    description: "A day range where from is on or before to",
  }),
);

export type DayRange = typeof DayRange.Type;

export const ProviderConnectionId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("ProviderConnectionId"),
);

export type ProviderConnectionId = typeof ProviderConnectionId.Type;

export const DailyTelemetryId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("DailyTelemetryId"),
);

export type DailyTelemetryId = typeof DailyTelemetryId.Type;

export const ActivityId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ActivityId"));

export type ActivityId = typeof ActivityId.Type;

export const ExternalActivityId = Schema.NonEmptyString.pipe(Schema.brand("ExternalActivityId"));

export type ExternalActivityId = typeof ExternalActivityId.Type;

export const HrvSample = Schema.Struct({
  recordedAt: Schema.DateTimeUtcFromString,
  value: Schema.Finite,
});

export type HrvSample = typeof HrvSample.Type;

export const CoreMetricValues = Schema.Struct({
  hrvAverage: Schema.NullOr(Schema.Finite),
  restingHeartRate: Schema.NullOr(Schema.Finite),
  firstHalfNightHeartRate: Schema.NullOr(Schema.Finite),
  allDayStress: Schema.NullOr(Schema.Finite),
  nightStress: Schema.NullOr(Schema.Finite),
  firstHalfNightStress: Schema.NullOr(Schema.Finite),
  sleepDurationSeconds: Schema.NullOr(Schema.Int),
  sleepOnsetAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  wakeAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  skinTemperatureDeviationCelsius: Schema.NullOr(Schema.Finite),
  respirationRate: Schema.NullOr(Schema.Finite),
  steps: Schema.NullOr(Schema.Int),
  trainingLoad: Schema.NullOr(Schema.Finite),
});

export type CoreMetricValues = typeof CoreMetricValues.Type;

export const DailyCoreMetrics = Schema.Struct({
  ...CoreMetricValues.fields,
  hrvSamples: Schema.Array(HrvSample),
});

export type DailyCoreMetrics = typeof DailyCoreMetrics.Type;

export const DailySecondaryMetrics = Schema.Struct({
  deepSleepSeconds: Schema.NullOr(Schema.Int),
  lightSleepSeconds: Schema.NullOr(Schema.Int),
  remSleepSeconds: Schema.NullOr(Schema.Int),
  awakeSleepSeconds: Schema.NullOr(Schema.Int),
  bodyBatteryHigh: Schema.NullOr(Schema.Int),
  bodyBatteryLow: Schema.NullOr(Schema.Int),
  bodyBatteryCharged: Schema.NullOr(Schema.Int),
  bodyBatteryDrained: Schema.NullOr(Schema.Int),
  sleepScore: Schema.NullOr(Schema.Int),
  activeKilocalories: Schema.NullOr(Schema.Int),
  moderateIntensityMinutes: Schema.NullOr(Schema.Int),
  vigorousIntensityMinutes: Schema.NullOr(Schema.Int),
  highStressSeconds: Schema.NullOr(Schema.Int),
  sleepAwakeCount: Schema.NullOr(Schema.Int),
});

export type DailySecondaryMetrics = typeof DailySecondaryMetrics.Type;

export class DailyTelemetry extends Schema.Class<DailyTelemetry, { readonly brand: unique symbol }>(
  "DailyTelemetry",
)({
  id: DailyTelemetryId,
  userId: UserId,
  day: Day,
  sourceProvider: TelemetryProviderKind,
  syncedAt: Schema.DateTimeUtcFromString,
  payloadHash: Schema.NullOr(Schema.String),
  coreMetrics: DailyCoreMetrics,
  secondaryMetrics: DailySecondaryMetrics,
}) {}

export class Activity extends Schema.Class<Activity, { readonly brand: unique symbol }>("Activity")(
  {
    id: ActivityId,
    userId: UserId,
    provider: TelemetryProviderKind,
    externalActivityId: ExternalActivityId,
    day: Day,
    activityType: Schema.NonEmptyString,
    name: Schema.NullOr(Schema.String),
    startedAt: Schema.DateTimeUtcFromString,
    endedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
    durationSeconds: Schema.NullOr(Schema.Finite),
    distanceMeters: Schema.NullOr(Schema.Finite),
    averageHeartRate: Schema.NullOr(Schema.Finite),
    maxHeartRate: Schema.NullOr(Schema.Finite),
    trainingLoad: Schema.NullOr(Schema.Finite),
    aerobicTrainingEffect: Schema.NullOr(Schema.Finite),
    anaerobicTrainingEffect: Schema.NullOr(Schema.Finite),
    calories: Schema.NullOr(Schema.Finite),
    hrZone1Seconds: Schema.NullOr(Schema.Finite),
    hrZone2Seconds: Schema.NullOr(Schema.Finite),
    hrZone3Seconds: Schema.NullOr(Schema.Finite),
    hrZone4Seconds: Schema.NullOr(Schema.Finite),
    hrZone5Seconds: Schema.NullOr(Schema.Finite),
    elevationGainMeters: Schema.NullOr(Schema.Finite),
    averagePowerWatts: Schema.NullOr(Schema.Finite),
    rawFitObjectKey: Schema.NullOr(Schema.NonEmptyString),
    syncedAt: Schema.DateTimeUtcFromString,
  },
) {}

export class ProviderConnection extends Schema.Class<
  ProviderConnection,
  { readonly brand: unique symbol }
>("ProviderConnection")({
  id: ProviderConnectionId,
  userId: UserId,
  provider: TelemetryProviderKind,
  status: ProviderConnectionStatus,
  expiresAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  connectedAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
  lastSyncedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
}) {}

export class SyncSummary extends Schema.Class<SyncSummary, { readonly brand: unique symbol }>(
  "SyncSummary",
)({
  provider: TelemetryProviderKind,
  range: DayRange,
  syncedDays: Schema.Int,
  syncedActivities: Schema.Int,
  syncedAt: Schema.DateTimeUtcFromString,
}) {}

export class TelemetryCoverage extends Schema.Class<
  TelemetryCoverage,
  { readonly brand: unique symbol }
>("TelemetryCoverage")({
  firstDay: Schema.NullOr(Day),
  lastDay: Schema.NullOr(Day),
  dayCount: Schema.Int,
  activityCount: Schema.Int,
}) {}

export class MetricSeriesDay extends Schema.Class<
  MetricSeriesDay,
  { readonly brand: unique symbol }
>("MetricSeriesDay")({
  day: Day,
  core: CoreMetricValues,
  secondary: DailySecondaryMetrics,
}) {}

export class MetricSeries extends Schema.Class<MetricSeries, { readonly brand: unique symbol }>(
  "MetricSeries",
)({
  range: DayRange,
  days: Schema.Array(MetricSeriesDay),
}) {}
