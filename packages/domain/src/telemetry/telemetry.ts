import { Schema } from "effect";

import { UserId } from "../identity/user.ts";

export const TelemetryProviderKind = Schema.Literals(["garmin", "intervals-icu"]);

export type TelemetryProviderKind = typeof TelemetryProviderKind.Type;

export const ProviderConnectionStatus = Schema.Literals(["active", "expired", "revoked"]);

export type ProviderConnectionStatus = typeof ProviderConnectionStatus.Type;

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInMonth = (year: number, month: number): number => {
  if (month === 2) return isLeapYear(year) ? 29 : 28;

  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;

  return 31;
};

export const isValidCalendarDay = (raw: string): boolean => {
  const match = DAY_PATTERN.exec(raw);

  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
};

export const Day = Schema.String.check(
  Schema.makeFilter(isValidCalendarDay, {
    identifier: "CalendarDay",
    description: "A valid calendar date formatted as YYYY-MM-DD",
  }),
).pipe(Schema.brand("Day"));

export type Day = typeof Day.Type;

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

export const DailyCoreMetrics = Schema.Struct({
  hrvAverage: Schema.NullOr(Schema.Finite),
  hrvSamples: Schema.Array(HrvSample),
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
