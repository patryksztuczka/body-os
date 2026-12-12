import { TelemetryCredentialError } from "@body-os/core/telemetry";
import type { ProviderActivity, ProviderDailyTelemetry } from "@body-os/core/telemetry";
import { Day, ExternalActivityId, isValidCalendarDay } from "@body-os/domain/telemetry/telemetry";
import type { HrvSample } from "@body-os/domain/telemetry/telemetry";
import { DateTime, Effect, Option, Schema } from "effect";

import { bytesToHex } from "./base64.ts";

const textEncoder = new TextEncoder();

const NullableFinite = Schema.optional(Schema.NullOr(Schema.Finite));

const NullableString = Schema.optional(Schema.NullOr(Schema.String));

export const GarminDailySummaryPayload = Schema.Struct({
  totalSteps: NullableFinite,
  restingHeartRate: NullableFinite,
  averageStressLevel: NullableFinite,
  bodyBatteryHighestValue: NullableFinite,
  bodyBatteryLowestValue: NullableFinite,
  bodyBatteryChargedValue: NullableFinite,
  bodyBatteryDrainedValue: NullableFinite,
  activeKilocalories: NullableFinite,
  moderateIntensityMinutes: NullableFinite,
  vigorousIntensityMinutes: NullableFinite,
  highStressDuration: NullableFinite,
});

export type GarminDailySummaryPayload = typeof GarminDailySummaryPayload.Type;

const GarminTimedValue = Schema.Struct({
  value: Schema.NullOr(Schema.Finite),
  startGMT: Schema.Finite,
});

const GarminSleepScoreOverall = Schema.Struct({
  value: NullableFinite,
});

const GarminSleepScores = Schema.Struct({
  overall: Schema.optional(Schema.NullOr(GarminSleepScoreOverall)),
});

const GarminDailySleepDto = Schema.Struct({
  sleepTimeSeconds: NullableFinite,
  sleepStartTimestampGMT: NullableFinite,
  sleepEndTimestampGMT: NullableFinite,
  deepSleepSeconds: NullableFinite,
  lightSleepSeconds: NullableFinite,
  remSleepSeconds: NullableFinite,
  awakeSleepSeconds: NullableFinite,
  awakeCount: NullableFinite,
  avgSleepStress: NullableFinite,
  averageRespirationValue: NullableFinite,
  avgSkinTempDeviationC: NullableFinite,
  sleepScores: Schema.optional(Schema.NullOr(GarminSleepScores)),
});

export const GarminSleepDataPayload = Schema.Struct({
  dailySleepDTO: Schema.optional(Schema.NullOr(GarminDailySleepDto)),
  restingHeartRate: NullableFinite,
  avgSkinTempDeviationC: NullableFinite,
  sleepHeartRate: Schema.optional(Schema.NullOr(Schema.Array(GarminTimedValue))),
  sleepStress: Schema.optional(Schema.NullOr(Schema.Array(GarminTimedValue))),
});

export type GarminSleepDataPayload = typeof GarminSleepDataPayload.Type;

const GarminHrvSummary = Schema.Struct({
  lastNightAvg: NullableFinite,
});

const GarminHrvReading = Schema.Struct({
  hrvValue: NullableFinite,
  readingTimeGMT: NullableString,
});

export const GarminHrvPayload = Schema.Struct({
  hrvSummary: Schema.optional(Schema.NullOr(GarminHrvSummary)),
  hrvReadings: Schema.optional(Schema.NullOr(Schema.Array(GarminHrvReading))),
});

export type GarminHrvPayload = typeof GarminHrvPayload.Type;

const GarminActivityType = Schema.Struct({
  typeKey: NullableString,
});

const GarminRawActivityId = Schema.Union([Schema.Finite, Schema.NonEmptyString]).pipe(
  Schema.brand("GarminRawActivityId"),
);

export const GarminActivityPayload = Schema.Struct({
  activityId: GarminRawActivityId,
  activityName: NullableString,
  activityType: Schema.optional(Schema.NullOr(GarminActivityType)),
  startTimeLocal: NullableString,
  startTimeGMT: NullableString,
  beginTimestamp: NullableFinite,
  duration: NullableFinite,
  distance: NullableFinite,
  averageHR: NullableFinite,
  maxHR: NullableFinite,
  activityTrainingLoad: NullableFinite,
  aerobicTrainingEffect: NullableFinite,
  anaerobicTrainingEffect: NullableFinite,
  calories: NullableFinite,
  hrTimeInZone_1: NullableFinite,
  hrTimeInZone_2: NullableFinite,
  hrTimeInZone_3: NullableFinite,
  hrTimeInZone_4: NullableFinite,
  hrTimeInZone_5: NullableFinite,
  elevationGain: NullableFinite,
  avgPower: NullableFinite,
});

export type GarminActivityPayload = typeof GarminActivityPayload.Type;

export const GarminActivityListPayload = Schema.Array(GarminActivityPayload);

const nonNegativeOrNull = (value: number | null | undefined): number | null =>
  value !== undefined && value !== null && Number.isFinite(value) && value >= 0 ? value : null;

const positiveOrNull = (value: number | null | undefined): number | null =>
  value !== undefined && value !== null && Number.isFinite(value) && value > 0 ? value : null;

const finiteOrNull = (value: number | null | undefined): number | null =>
  value !== undefined && value !== null && Number.isFinite(value) ? value : null;

const nonNegativeIntOrNull = (value: number | null | undefined): number | null => {
  const valid = nonNegativeOrNull(value);

  return valid === null ? null : Math.round(valid);
};

const timestampMillisToUtc = (millis: number | null | undefined): DateTime.Utc | null => {
  if (millis === undefined || millis === null || !Number.isFinite(millis) || millis <= 0) {
    return null;
  }

  return Option.getOrNull(DateTime.make(Math.round(millis)));
};

const parseGarminGmtTimestamp = (raw: string | null | undefined): DateTime.Utc | null => {
  if (raw === undefined || raw === null) return null;

  const trimmed = raw.trim();

  if (trimmed.length === 0) return null;

  const isoCandidate = trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T");
  const withZone = /(?:Z|[+-]\d{2}:\d{2})$/.test(isoCandidate) ? isoCandidate : `${isoCandidate}Z`;

  return Option.getOrNull(DateTime.make(withZone));
};

const averageOf = (values: ReadonlyArray<number>): number | null => {
  if (values.length === 0) return null;

  let total = 0;

  for (const value of values) {
    total += value;
  }

  return Math.round((total / values.length) * 100) / 100;
};

export interface NightWindowMetrics {
  readonly firstHalfNightHeartRate: number | null;
  readonly firstHalfNightStress: number | null;
  readonly fallbackNightStress: number | null;
}

export const computeNightWindowMetrics = (
  sleep: GarminSleepDataPayload | null,
): NightWindowMetrics => {
  const dto = sleep?.dailySleepDTO ?? null;
  const startMillis = positiveOrNull(dto?.sleepStartTimestampGMT);
  const endMillis = positiveOrNull(dto?.sleepEndTimestampGMT);

  const midpointMillis =
    startMillis !== null && endMillis !== null && endMillis > startMillis
      ? startMillis + (endMillis - startMillis) / 2
      : null;

  const firstHalfHeartRates: Array<number> = [];

  for (const sample of sleep?.sleepHeartRate ?? []) {
    if (
      midpointMillis !== null &&
      startMillis !== null &&
      sample.value !== null &&
      sample.value > 0 &&
      sample.startGMT >= startMillis &&
      sample.startGMT < midpointMillis
    ) {
      firstHalfHeartRates.push(sample.value);
    }
  }

  const firstHalfStressValues: Array<number> = [];
  const allNightStressValues: Array<number> = [];

  for (const sample of sleep?.sleepStress ?? []) {
    if (sample.value === null || sample.value < 0) continue;

    if (
      startMillis === null ||
      endMillis === null ||
      (sample.startGMT >= startMillis && sample.startGMT <= endMillis)
    ) {
      allNightStressValues.push(sample.value);
    }

    if (
      midpointMillis !== null &&
      startMillis !== null &&
      sample.startGMT >= startMillis &&
      sample.startGMT < midpointMillis
    ) {
      firstHalfStressValues.push(sample.value);
    }
  }

  return {
    firstHalfNightHeartRate: averageOf(firstHalfHeartRates),
    firstHalfNightStress: averageOf(firstHalfStressValues),
    fallbackNightStress: averageOf(allNightStressValues),
  };
};

const extractHrvSamples = (hrv: GarminHrvPayload | null): ReadonlyArray<HrvSample> => {
  const samples: Array<HrvSample> = [];

  for (const reading of hrv?.hrvReadings ?? []) {
    const value = positiveOrNull(reading.hrvValue);
    const recordedAt = parseGarminGmtTimestamp(reading.readingTimeGMT);

    if (value !== null && recordedAt !== null) {
      samples.push({ recordedAt, value });
    }
  }

  return samples;
};

export const normalizeDailyTelemetry = (input: {
  readonly day: Day;
  readonly summary: GarminDailySummaryPayload | null;
  readonly sleep: GarminSleepDataPayload | null;
  readonly hrv: GarminHrvPayload | null;
  readonly dailyTrainingLoad: number | null;
  readonly payloadHash: string | null;
}): ProviderDailyTelemetry => {
  const dto = input.sleep?.dailySleepDTO ?? null;
  const nightWindow = computeNightWindowMetrics(input.sleep);

  const restingHeartRate =
    positiveOrNull(input.summary?.restingHeartRate) ??
    positiveOrNull(input.sleep?.restingHeartRate);

  const nightStress = nonNegativeOrNull(dto?.avgSleepStress) ?? nightWindow.fallbackNightStress;

  const skinTemperatureDeviationCelsius =
    finiteOrNull(input.sleep?.avgSkinTempDeviationC) ?? finiteOrNull(dto?.avgSkinTempDeviationC);

  return {
    day: input.day,
    payloadHash: input.payloadHash,
    coreMetrics: {
      hrvAverage: positiveOrNull(input.hrv?.hrvSummary?.lastNightAvg),
      hrvSamples: extractHrvSamples(input.hrv),
      restingHeartRate,
      firstHalfNightHeartRate: nightWindow.firstHalfNightHeartRate,
      allDayStress: nonNegativeOrNull(input.summary?.averageStressLevel),
      nightStress,
      firstHalfNightStress: nightWindow.firstHalfNightStress,
      sleepDurationSeconds: nonNegativeIntOrNull(dto?.sleepTimeSeconds),
      sleepOnsetAt: timestampMillisToUtc(dto?.sleepStartTimestampGMT),
      wakeAt: timestampMillisToUtc(dto?.sleepEndTimestampGMT),
      skinTemperatureDeviationCelsius,
      respirationRate: positiveOrNull(dto?.averageRespirationValue),
      steps: nonNegativeIntOrNull(input.summary?.totalSteps),
      trainingLoad: nonNegativeOrNull(input.dailyTrainingLoad),
    },
    secondaryMetrics: {
      deepSleepSeconds: nonNegativeIntOrNull(dto?.deepSleepSeconds),
      lightSleepSeconds: nonNegativeIntOrNull(dto?.lightSleepSeconds),
      remSleepSeconds: nonNegativeIntOrNull(dto?.remSleepSeconds),
      awakeSleepSeconds: nonNegativeIntOrNull(dto?.awakeSleepSeconds),
      bodyBatteryHigh: nonNegativeIntOrNull(input.summary?.bodyBatteryHighestValue),
      bodyBatteryLow: nonNegativeIntOrNull(input.summary?.bodyBatteryLowestValue),
      bodyBatteryCharged: nonNegativeIntOrNull(input.summary?.bodyBatteryChargedValue),
      bodyBatteryDrained: nonNegativeIntOrNull(input.summary?.bodyBatteryDrainedValue),
      sleepScore: nonNegativeIntOrNull(dto?.sleepScores?.overall?.value),
      activeKilocalories: nonNegativeIntOrNull(input.summary?.activeKilocalories),
      moderateIntensityMinutes: nonNegativeIntOrNull(input.summary?.moderateIntensityMinutes),
      vigorousIntensityMinutes: nonNegativeIntOrNull(input.summary?.vigorousIntensityMinutes),
      highStressSeconds: nonNegativeIntOrNull(input.summary?.highStressDuration),
      sleepAwakeCount: nonNegativeIntOrNull(dto?.awakeCount),
    },
  };
};

const extractDayFromTimestampString = (raw: string | null | undefined): Day | null => {
  if (raw === undefined || raw === null) return null;

  const candidate = raw.trim().slice(0, 10);

  return isValidCalendarDay(candidate) ? Day.make(candidate) : null;
};

export const normalizeActivity = (payload: GarminActivityPayload): ProviderActivity | null => {
  const startedAt =
    parseGarminGmtTimestamp(payload.startTimeGMT) ?? timestampMillisToUtc(payload.beginTimestamp);

  if (startedAt === null) return null;

  const day =
    extractDayFromTimestampString(payload.startTimeLocal) ??
    extractDayFromTimestampString(payload.startTimeGMT) ??
    extractDayFromTimestampString(DateTime.formatIso(startedAt));

  if (day === null) return null;

  const durationSeconds = nonNegativeOrNull(payload.duration);

  const endedAt =
    durationSeconds !== null
      ? DateTime.add(startedAt, { milliseconds: Math.round(durationSeconds * 1000) })
      : null;

  const rawType = payload.activityType?.typeKey?.trim() ?? "";
  const activityType = rawType.length > 0 ? rawType : "other";
  const rawName = payload.activityName?.trim() ?? "";

  return {
    externalActivityId: ExternalActivityId.make(String(payload.activityId)),
    day,
    activityType,
    name: rawName.length > 0 ? rawName : null,
    startedAt,
    endedAt,
    durationSeconds,
    distanceMeters: nonNegativeOrNull(payload.distance),
    averageHeartRate: positiveOrNull(payload.averageHR),
    maxHeartRate: positiveOrNull(payload.maxHR),
    trainingLoad: nonNegativeOrNull(payload.activityTrainingLoad),
    aerobicTrainingEffect: nonNegativeOrNull(payload.aerobicTrainingEffect),
    anaerobicTrainingEffect: nonNegativeOrNull(payload.anaerobicTrainingEffect),
    calories: nonNegativeOrNull(payload.calories),
    hrZone1Seconds: nonNegativeOrNull(payload.hrTimeInZone_1),
    hrZone2Seconds: nonNegativeOrNull(payload.hrTimeInZone_2),
    hrZone3Seconds: nonNegativeOrNull(payload.hrTimeInZone_3),
    hrZone4Seconds: nonNegativeOrNull(payload.hrTimeInZone_4),
    hrZone5Seconds: nonNegativeOrNull(payload.hrTimeInZone_5),
    elevationGainMeters: nonNegativeOrNull(payload.elevationGain),
    averagePowerWatts: positiveOrNull(payload.avgPower),
    rawFitObjectKey: null,
  };
};

export const computePayloadHash = (
  payload: string,
): Effect.Effect<string, TelemetryCredentialError> =>
  Effect.tryPromise({
    try: async () => {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", textEncoder.encode(payload));

      return bytesToHex(new Uint8Array(digest));
    },
    catch: (cause) =>
      new TelemetryCredentialError({
        provider: "garmin",
        reason: "Failed to hash telemetry payload",
        cause,
      }),
  });
