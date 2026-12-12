import {
  ProviderConnectionStore,
  TelemetryStorageError,
  TelemetryStore,
} from "@body-os/core/telemetry";
import type {
  ActivityRecord,
  DailyTelemetryRecord,
  EncryptedProviderConnection,
  UpsertProviderConnectionInput,
} from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import {
  Activity,
  ActivityId,
  DailyTelemetry,
  DailyTelemetryId,
  Day,
  ExternalActivityId,
  HrvSample,
  ProviderConnectionId,
  ProviderConnectionStatus,
  TelemetryCoverage,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const HrvSamplesSchema = Schema.Array(HrvSample);

const encodeHrvSamples = Schema.encodeEffect(Schema.fromJsonString(HrvSamplesSchema));

const DailyTelemetryRow = Schema.Struct({
  id: DailyTelemetryId,
  userId: UserId,
  day: Day,
  sourceProvider: TelemetryProviderKind,
  syncedAt: Schema.DateTimeUtcFromDate,
  payloadHash: Schema.NullOr(Schema.String),
  hrvAverage: Schema.NullOr(Schema.Finite),
  hrvSamples: HrvSamplesSchema,
  restingHeartRate: Schema.NullOr(Schema.Finite),
  firstHalfNightHeartRate: Schema.NullOr(Schema.Finite),
  allDayStress: Schema.NullOr(Schema.Finite),
  nightStress: Schema.NullOr(Schema.Finite),
  firstHalfNightStress: Schema.NullOr(Schema.Finite),
  sleepDurationSeconds: Schema.NullOr(Schema.Int),
  sleepOnsetAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  wakeAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  skinTemperatureDeviationCelsius: Schema.NullOr(Schema.Finite),
  respirationRate: Schema.NullOr(Schema.Finite),
  steps: Schema.NullOr(Schema.Int),
  trainingLoad: Schema.NullOr(Schema.Finite),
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

const ActivityRow = Schema.Struct({
  id: ActivityId,
  userId: UserId,
  provider: TelemetryProviderKind,
  externalActivityId: ExternalActivityId,
  day: Day,
  activityType: Schema.NonEmptyString,
  name: Schema.NullOr(Schema.String),
  startedAt: Schema.DateTimeUtcFromDate,
  endedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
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
  syncedAt: Schema.DateTimeUtcFromDate,
});

const ProviderConnectionRow = Schema.Struct({
  id: ProviderConnectionId,
  userId: UserId,
  provider: TelemetryProviderKind,
  encryptedCredentials: Schema.String,
  encryptionIv: Schema.String,
  keyVersion: Schema.Int,
  status: ProviderConnectionStatus,
  expiresAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  connectedAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
  lastSyncedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
});

const UserDayKey = Schema.Struct({
  userId: UserId,
  day: Day,
});

const CoverageRow = Schema.Struct({
  firstDay: Schema.NullOr(Day),
  lastDay: Schema.NullOr(Day),
  dayCount: Schema.Int,
  activityCount: Schema.Int,
});

const UserKey = Schema.Struct({ userId: UserId });

const ProviderKey = Schema.Struct({ provider: TelemetryProviderKind });

const UserRangeKey = Schema.Struct({
  userId: UserId,
  from: Day,
  to: Day,
});

const UserProviderKey = Schema.Struct({
  userId: UserId,
  provider: TelemetryProviderKind,
});

const UpdateConnectionStatusRequest = Schema.Struct({
  userId: UserId,
  provider: TelemetryProviderKind,
  status: ProviderConnectionStatus,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const MarkConnectionSyncedRequest = Schema.Struct({
  userId: UserId,
  provider: TelemetryProviderKind,
  syncedAt: Schema.DateTimeUtcFromDate,
});

const UpsertDailyTelemetryRequest = Schema.Struct({
  userId: UserId,
  day: Day,
  sourceProvider: TelemetryProviderKind,
  syncedAt: Schema.DateTimeUtcFromDate,
  payloadHash: Schema.NullOr(Schema.String),
  hrvAverage: Schema.NullOr(Schema.Finite),
  hrvSamplesJson: Schema.String,
  restingHeartRate: Schema.NullOr(Schema.Finite),
  firstHalfNightHeartRate: Schema.NullOr(Schema.Finite),
  allDayStress: Schema.NullOr(Schema.Finite),
  nightStress: Schema.NullOr(Schema.Finite),
  firstHalfNightStress: Schema.NullOr(Schema.Finite),
  sleepDurationSeconds: Schema.NullOr(Schema.Int),
  sleepOnsetAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  wakeAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  skinTemperatureDeviationCelsius: Schema.NullOr(Schema.Finite),
  respirationRate: Schema.NullOr(Schema.Finite),
  steps: Schema.NullOr(Schema.Int),
  trainingLoad: Schema.NullOr(Schema.Finite),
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

const UpsertActivityRequest = Schema.Struct({
  userId: UserId,
  provider: TelemetryProviderKind,
  externalActivityId: ExternalActivityId,
  day: Day,
  activityType: Schema.NonEmptyString,
  name: Schema.NullOr(Schema.String),
  startedAt: Schema.DateTimeUtcFromDate,
  endedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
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
  syncedAt: Schema.DateTimeUtcFromDate,
});

const UpsertProviderConnectionRequest = Schema.Struct({
  userId: UserId,
  provider: TelemetryProviderKind,
  encryptedCredentials: Schema.String,
  encryptionIv: Schema.String,
  keyVersion: Schema.Int,
  status: ProviderConnectionStatus,
  expiresAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  now: Schema.DateTimeUtcFromDate,
});

const toDailyTelemetry = (row: typeof DailyTelemetryRow.Type): DailyTelemetry =>
  new DailyTelemetry({
    id: row.id,
    userId: row.userId,
    day: row.day,
    sourceProvider: row.sourceProvider,
    syncedAt: row.syncedAt,
    payloadHash: row.payloadHash,
    coreMetrics: {
      hrvAverage: row.hrvAverage,
      hrvSamples: row.hrvSamples,
      restingHeartRate: row.restingHeartRate,
      firstHalfNightHeartRate: row.firstHalfNightHeartRate,
      allDayStress: row.allDayStress,
      nightStress: row.nightStress,
      firstHalfNightStress: row.firstHalfNightStress,
      sleepDurationSeconds: row.sleepDurationSeconds,
      sleepOnsetAt: row.sleepOnsetAt,
      wakeAt: row.wakeAt,
      skinTemperatureDeviationCelsius: row.skinTemperatureDeviationCelsius,
      respirationRate: row.respirationRate,
      steps: row.steps,
      trainingLoad: row.trainingLoad,
    },
    secondaryMetrics: {
      deepSleepSeconds: row.deepSleepSeconds,
      lightSleepSeconds: row.lightSleepSeconds,
      remSleepSeconds: row.remSleepSeconds,
      awakeSleepSeconds: row.awakeSleepSeconds,
      bodyBatteryHigh: row.bodyBatteryHigh,
      bodyBatteryLow: row.bodyBatteryLow,
      bodyBatteryCharged: row.bodyBatteryCharged,
      bodyBatteryDrained: row.bodyBatteryDrained,
      sleepScore: row.sleepScore,
      activeKilocalories: row.activeKilocalories,
      moderateIntensityMinutes: row.moderateIntensityMinutes,
      vigorousIntensityMinutes: row.vigorousIntensityMinutes,
      highStressSeconds: row.highStressSeconds,
      sleepAwakeCount: row.sleepAwakeCount,
    },
  });

const toActivity = (row: typeof ActivityRow.Type): Activity => new Activity(row);

const toProviderConnection = (
  row: typeof ProviderConnectionRow.Type,
): EncryptedProviderConnection => row;

const mapStorageError =
  (operation: string) =>
  (cause: unknown): TelemetryStorageError =>
    new TelemetryStorageError({ operation, cause });

export const TelemetryRepository = {
  layer: Layer.effect(
    TelemetryStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const dailyColumns = sql.literal(`
        "id",
        "user_id" as "userId",
        to_char("day", 'YYYY-MM-DD') as "day",
        "source_provider" as "sourceProvider",
        "synced_at" as "syncedAt",
        "payload_hash" as "payloadHash",
        "hrv_average" as "hrvAverage",
        "hrv_samples" as "hrvSamples",
        "resting_heart_rate" as "restingHeartRate",
        "first_half_night_heart_rate" as "firstHalfNightHeartRate",
        "all_day_stress" as "allDayStress",
        "night_stress" as "nightStress",
        "first_half_night_stress" as "firstHalfNightStress",
        "sleep_duration_seconds" as "sleepDurationSeconds",
        "sleep_onset_at" as "sleepOnsetAt",
        "wake_at" as "wakeAt",
        "skin_temperature_deviation_celsius" as "skinTemperatureDeviationCelsius",
        "respiration_rate" as "respirationRate",
        "steps",
        "training_load" as "trainingLoad",
        "deep_sleep_seconds" as "deepSleepSeconds",
        "light_sleep_seconds" as "lightSleepSeconds",
        "rem_sleep_seconds" as "remSleepSeconds",
        "awake_sleep_seconds" as "awakeSleepSeconds",
        "body_battery_high" as "bodyBatteryHigh",
        "body_battery_low" as "bodyBatteryLow",
        "body_battery_charged" as "bodyBatteryCharged",
        "body_battery_drained" as "bodyBatteryDrained",
        "sleep_score" as "sleepScore",
        "active_kilocalories" as "activeKilocalories",
        "moderate_intensity_minutes" as "moderateIntensityMinutes",
        "vigorous_intensity_minutes" as "vigorousIntensityMinutes",
        "high_stress_seconds" as "highStressSeconds",
        "sleep_awake_count" as "sleepAwakeCount"
      `);

      const activityColumns = sql.literal(`
        "id",
        "user_id" as "userId",
        "provider",
        "external_activity_id" as "externalActivityId",
        to_char("day", 'YYYY-MM-DD') as "day",
        "activity_type" as "activityType",
        "name",
        "started_at" as "startedAt",
        "ended_at" as "endedAt",
        "duration_seconds" as "durationSeconds",
        "distance_meters" as "distanceMeters",
        "average_heart_rate" as "averageHeartRate",
        "max_heart_rate" as "maxHeartRate",
        "training_load" as "trainingLoad",
        "aerobic_training_effect" as "aerobicTrainingEffect",
        "anaerobic_training_effect" as "anaerobicTrainingEffect",
        "calories",
        "hr_zone_1_seconds" as "hrZone1Seconds",
        "hr_zone_2_seconds" as "hrZone2Seconds",
        "hr_zone_3_seconds" as "hrZone3Seconds",
        "hr_zone_4_seconds" as "hrZone4Seconds",
        "hr_zone_5_seconds" as "hrZone5Seconds",
        "elevation_gain_meters" as "elevationGainMeters",
        "average_power_watts" as "averagePowerWatts",
        "raw_fit_object_key" as "rawFitObjectKey",
        "synced_at" as "syncedAt"
      `);

      const upsertOneDay = SqlSchema.findOne({
        Request: UpsertDailyTelemetryRequest,
        Result: DailyTelemetryRow,
        execute: (record) => sql`
          insert into "telemetry_daily_records" (
            "user_id",
            "day",
            "source_provider",
            "synced_at",
            "payload_hash",
            "hrv_average",
            "hrv_samples",
            "resting_heart_rate",
            "first_half_night_heart_rate",
            "all_day_stress",
            "night_stress",
            "first_half_night_stress",
            "sleep_duration_seconds",
            "sleep_onset_at",
            "wake_at",
            "skin_temperature_deviation_celsius",
            "respiration_rate",
            "steps",
            "training_load",
            "deep_sleep_seconds",
            "light_sleep_seconds",
            "rem_sleep_seconds",
            "awake_sleep_seconds",
            "body_battery_high",
            "body_battery_low",
            "body_battery_charged",
            "body_battery_drained",
            "sleep_score",
            "active_kilocalories",
            "moderate_intensity_minutes",
            "vigorous_intensity_minutes",
            "high_stress_seconds",
            "sleep_awake_count"
          )
          values (
            ${record.userId},
            ${record.day}::date,
            ${record.sourceProvider},
            ${record.syncedAt},
            ${record.payloadHash},
            ${record.hrvAverage},
            ${record.hrvSamplesJson}::jsonb,
            ${record.restingHeartRate},
            ${record.firstHalfNightHeartRate},
            ${record.allDayStress},
            ${record.nightStress},
            ${record.firstHalfNightStress},
            ${record.sleepDurationSeconds},
            ${record.sleepOnsetAt},
            ${record.wakeAt},
            ${record.skinTemperatureDeviationCelsius},
            ${record.respirationRate},
            ${record.steps},
            ${record.trainingLoad},
            ${record.deepSleepSeconds},
            ${record.lightSleepSeconds},
            ${record.remSleepSeconds},
            ${record.awakeSleepSeconds},
            ${record.bodyBatteryHigh},
            ${record.bodyBatteryLow},
            ${record.bodyBatteryCharged},
            ${record.bodyBatteryDrained},
            ${record.sleepScore},
            ${record.activeKilocalories},
            ${record.moderateIntensityMinutes},
            ${record.vigorousIntensityMinutes},
            ${record.highStressSeconds},
            ${record.sleepAwakeCount}
          )
          on conflict ("user_id", "day") do update set
            "source_provider" = excluded."source_provider",
            "synced_at" = excluded."synced_at",
            "payload_hash" = excluded."payload_hash",
            "hrv_average" = excluded."hrv_average",
            "hrv_samples" = excluded."hrv_samples",
            "resting_heart_rate" = excluded."resting_heart_rate",
            "first_half_night_heart_rate" = excluded."first_half_night_heart_rate",
            "all_day_stress" = excluded."all_day_stress",
            "night_stress" = excluded."night_stress",
            "first_half_night_stress" = excluded."first_half_night_stress",
            "sleep_duration_seconds" = excluded."sleep_duration_seconds",
            "sleep_onset_at" = excluded."sleep_onset_at",
            "wake_at" = excluded."wake_at",
            "skin_temperature_deviation_celsius" = excluded."skin_temperature_deviation_celsius",
            "respiration_rate" = excluded."respiration_rate",
            "steps" = excluded."steps",
            "training_load" = excluded."training_load",
            "deep_sleep_seconds" = excluded."deep_sleep_seconds",
            "light_sleep_seconds" = excluded."light_sleep_seconds",
            "rem_sleep_seconds" = excluded."rem_sleep_seconds",
            "awake_sleep_seconds" = excluded."awake_sleep_seconds",
            "body_battery_high" = excluded."body_battery_high",
            "body_battery_low" = excluded."body_battery_low",
            "body_battery_charged" = excluded."body_battery_charged",
            "body_battery_drained" = excluded."body_battery_drained",
            "sleep_score" = excluded."sleep_score",
            "active_kilocalories" = excluded."active_kilocalories",
            "moderate_intensity_minutes" = excluded."moderate_intensity_minutes",
            "vigorous_intensity_minutes" = excluded."vigorous_intensity_minutes",
            "high_stress_seconds" = excluded."high_stress_seconds",
            "sleep_awake_count" = excluded."sleep_awake_count"
          returning ${dailyColumns}
        `,
      });

      const upsertOneActivity = SqlSchema.findOne({
        Request: UpsertActivityRequest,
        Result: ActivityRow,
        execute: (record) => sql`
          insert into "telemetry_activities" (
            "user_id",
            "provider",
            "external_activity_id",
            "day",
            "activity_type",
            "name",
            "started_at",
            "ended_at",
            "duration_seconds",
            "distance_meters",
            "average_heart_rate",
            "max_heart_rate",
            "training_load",
            "aerobic_training_effect",
            "anaerobic_training_effect",
            "calories",
            "hr_zone_1_seconds",
            "hr_zone_2_seconds",
            "hr_zone_3_seconds",
            "hr_zone_4_seconds",
            "hr_zone_5_seconds",
            "elevation_gain_meters",
            "average_power_watts",
            "raw_fit_object_key",
            "synced_at"
          )
          values (
            ${record.userId},
            ${record.provider},
            ${record.externalActivityId},
            ${record.day}::date,
            ${record.activityType},
            ${record.name},
            ${record.startedAt},
            ${record.endedAt},
            ${record.durationSeconds},
            ${record.distanceMeters},
            ${record.averageHeartRate},
            ${record.maxHeartRate},
            ${record.trainingLoad},
            ${record.aerobicTrainingEffect},
            ${record.anaerobicTrainingEffect},
            ${record.calories},
            ${record.hrZone1Seconds},
            ${record.hrZone2Seconds},
            ${record.hrZone3Seconds},
            ${record.hrZone4Seconds},
            ${record.hrZone5Seconds},
            ${record.elevationGainMeters},
            ${record.averagePowerWatts},
            ${record.rawFitObjectKey},
            ${record.syncedAt}
          )
          on conflict ("user_id", "provider", "external_activity_id") do update set
            "day" = excluded."day",
            "activity_type" = excluded."activity_type",
            "name" = excluded."name",
            "started_at" = excluded."started_at",
            "ended_at" = excluded."ended_at",
            "duration_seconds" = excluded."duration_seconds",
            "distance_meters" = excluded."distance_meters",
            "average_heart_rate" = excluded."average_heart_rate",
            "max_heart_rate" = excluded."max_heart_rate",
            "training_load" = excluded."training_load",
            "aerobic_training_effect" = excluded."aerobic_training_effect",
            "anaerobic_training_effect" = excluded."anaerobic_training_effect",
            "calories" = excluded."calories",
            "hr_zone_1_seconds" = excluded."hr_zone_1_seconds",
            "hr_zone_2_seconds" = excluded."hr_zone_2_seconds",
            "hr_zone_3_seconds" = excluded."hr_zone_3_seconds",
            "hr_zone_4_seconds" = excluded."hr_zone_4_seconds",
            "hr_zone_5_seconds" = excluded."hr_zone_5_seconds",
            "elevation_gain_meters" = excluded."elevation_gain_meters",
            "average_power_watts" = excluded."average_power_watts",
            "raw_fit_object_key" = coalesce(
              excluded."raw_fit_object_key",
              "telemetry_activities"."raw_fit_object_key"
            ),
            "synced_at" = excluded."synced_at"
          returning ${activityColumns}
        `,
      });

      const selectDailyByDay = SqlSchema.findOneOption({
        Request: UserDayKey,
        Result: DailyTelemetryRow,
        execute: ({ userId, day }) => sql`
          select ${dailyColumns}
          from "telemetry_daily_records"
          where "user_id" = ${userId} and "day" = ${day}::date
        `,
      });

      const selectDailyRange = SqlSchema.findAll({
        Request: UserRangeKey,
        Result: DailyTelemetryRow,
        execute: ({ userId, from, to }) => sql`
          select ${dailyColumns}
          from "telemetry_daily_records"
          where "user_id" = ${userId}
            and "day" >= ${from}::date
            and "day" <= ${to}::date
          order by "day" asc
        `,
      });

      const selectActivitiesRange = SqlSchema.findAll({
        Request: UserRangeKey,
        Result: ActivityRow,
        execute: ({ userId, from, to }) => sql`
          select ${activityColumns}
          from "telemetry_activities"
          where "user_id" = ${userId}
            and "day" >= ${from}::date
            and "day" <= ${to}::date
          order by "started_at" asc, "id" asc
        `,
      });

      const selectCoverage = SqlSchema.findOne({
        Request: UserKey,
        Result: CoverageRow,
        execute: ({ userId }) => sql`
          select
            (select to_char(min("day"), 'YYYY-MM-DD') from "telemetry_daily_records" where "user_id" = ${userId}) as "firstDay",
            (select to_char(max("day"), 'YYYY-MM-DD') from "telemetry_daily_records" where "user_id" = ${userId}) as "lastDay",
            (select count(*)::int from "telemetry_daily_records" where "user_id" = ${userId}) as "dayCount",
            (select count(*)::int from "telemetry_activities" where "user_id" = ${userId}) as "activityCount"
        `,
      });

      const upsertDailyRecord = (record: DailyTelemetryRecord) =>
        Effect.gen(function* () {
          const hrvSamplesJson = yield* encodeHrvSamples(record.coreMetrics.hrvSamples);

          const row = yield* upsertOneDay({
            userId: record.userId,
            day: record.day,
            sourceProvider: record.sourceProvider,
            syncedAt: record.syncedAt,
            payloadHash: record.payloadHash,
            hrvAverage: record.coreMetrics.hrvAverage,
            hrvSamplesJson,
            restingHeartRate: record.coreMetrics.restingHeartRate,
            firstHalfNightHeartRate: record.coreMetrics.firstHalfNightHeartRate,
            allDayStress: record.coreMetrics.allDayStress,
            nightStress: record.coreMetrics.nightStress,
            firstHalfNightStress: record.coreMetrics.firstHalfNightStress,
            sleepDurationSeconds: record.coreMetrics.sleepDurationSeconds,
            sleepOnsetAt: record.coreMetrics.sleepOnsetAt,
            wakeAt: record.coreMetrics.wakeAt,
            skinTemperatureDeviationCelsius: record.coreMetrics.skinTemperatureDeviationCelsius,
            respirationRate: record.coreMetrics.respirationRate,
            steps: record.coreMetrics.steps,
            trainingLoad: record.coreMetrics.trainingLoad,
            deepSleepSeconds: record.secondaryMetrics.deepSleepSeconds,
            lightSleepSeconds: record.secondaryMetrics.lightSleepSeconds,
            remSleepSeconds: record.secondaryMetrics.remSleepSeconds,
            awakeSleepSeconds: record.secondaryMetrics.awakeSleepSeconds,
            bodyBatteryHigh: record.secondaryMetrics.bodyBatteryHigh,
            bodyBatteryLow: record.secondaryMetrics.bodyBatteryLow,
            bodyBatteryCharged: record.secondaryMetrics.bodyBatteryCharged,
            bodyBatteryDrained: record.secondaryMetrics.bodyBatteryDrained,
            sleepScore: record.secondaryMetrics.sleepScore,
            activeKilocalories: record.secondaryMetrics.activeKilocalories,
            moderateIntensityMinutes: record.secondaryMetrics.moderateIntensityMinutes,
            vigorousIntensityMinutes: record.secondaryMetrics.vigorousIntensityMinutes,
            highStressSeconds: record.secondaryMetrics.highStressSeconds,
            sleepAwakeCount: record.secondaryMetrics.sleepAwakeCount,
          });

          return toDailyTelemetry(row);
        });

      const upsertActivityRecord = (record: ActivityRecord) =>
        upsertOneActivity(record).pipe(Effect.map(toActivity));

      return TelemetryStore.of({
        upsertDailyTelemetry: (records) =>
          (records.length === 0
            ? Effect.succeed([])
            : sql.withTransaction(Effect.forEach(records, upsertDailyRecord))
          ).pipe(Effect.mapError(mapStorageError("upsertDailyTelemetry"))),

        upsertActivities: (records) =>
          (records.length === 0
            ? Effect.succeed([])
            : sql.withTransaction(Effect.forEach(records, upsertActivityRecord))
          ).pipe(Effect.mapError(mapStorageError("upsertActivities"))),

        findDailyTelemetryByDay: (userId, day) =>
          selectDailyByDay({ userId, day }).pipe(
            Effect.map(Option.map(toDailyTelemetry)),
            Effect.mapError(mapStorageError("findDailyTelemetryByDay")),
          ),

        listDailyTelemetry: (userId, range) =>
          selectDailyRange({ userId, from: range.from, to: range.to }).pipe(
            Effect.map((rows) => rows.map(toDailyTelemetry)),
            Effect.mapError(mapStorageError("listDailyTelemetry")),
          ),

        listActivities: (userId, range) =>
          selectActivitiesRange({ userId, from: range.from, to: range.to }).pipe(
            Effect.map((rows) => rows.map(toActivity)),
            Effect.mapError(mapStorageError("listActivities")),
          ),

        findCoverage: (userId) =>
          selectCoverage({ userId }).pipe(
            Effect.map((row) => new TelemetryCoverage(row)),
            Effect.mapError(mapStorageError("findTelemetryCoverage")),
          ),
      });
    }),
  ),
};

export const ProviderConnectionRepository = {
  layer: Layer.effect(
    ProviderConnectionStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const connectionColumns = sql.literal(`
        "id",
        "user_id" as "userId",
        "provider",
        "encrypted_credentials" as "encryptedCredentials",
        "encryption_iv" as "encryptionIv",
        "key_version" as "keyVersion",
        "status",
        "expires_at" as "expiresAt",
        "connected_at" as "connectedAt",
        "updated_at" as "updatedAt",
        "last_synced_at" as "lastSyncedAt"
      `);

      const selectOne = SqlSchema.findOneOption({
        Request: UserProviderKey,
        Result: ProviderConnectionRow,
        execute: ({ userId, provider }) => sql`
          select ${connectionColumns}
          from "telemetry_provider_connections"
          where "user_id" = ${userId} and "provider" = ${provider}
        `,
      });

      const selectActive = SqlSchema.findAll({
        Request: ProviderKey,
        Result: ProviderConnectionRow,
        execute: ({ provider }) => sql`
          select ${connectionColumns}
          from "telemetry_provider_connections"
          where "provider" = ${provider} and "status" = 'active'
          order by "connected_at" asc, "id" asc
        `,
      });

      const upsertOne = SqlSchema.findOne({
        Request: UpsertProviderConnectionRequest,
        Result: ProviderConnectionRow,
        execute: (input) => sql`
          insert into "telemetry_provider_connections" (
            "user_id",
            "provider",
            "encrypted_credentials",
            "encryption_iv",
            "key_version",
            "status",
            "expires_at",
            "connected_at",
            "updated_at"
          )
          values (
            ${input.userId},
            ${input.provider},
            ${input.encryptedCredentials},
            ${input.encryptionIv},
            ${input.keyVersion},
            ${input.status},
            ${input.expiresAt},
            ${input.now},
            ${input.now}
          )
          on conflict ("user_id", "provider") do update set
            "encrypted_credentials" = excluded."encrypted_credentials",
            "encryption_iv" = excluded."encryption_iv",
            "key_version" = excluded."key_version",
            "status" = excluded."status",
            "expires_at" = excluded."expires_at",
            "updated_at" = excluded."updated_at"
          returning ${connectionColumns}
        `,
      });

      const updateOneStatus = SqlSchema.void({
        Request: UpdateConnectionStatusRequest,
        execute: ({ userId, provider, status, updatedAt }) => sql`
          update "telemetry_provider_connections"
          set "status" = ${status}, "updated_at" = ${updatedAt}
          where "user_id" = ${userId} and "provider" = ${provider}
        `,
      });

      const markOneSynced = SqlSchema.void({
        Request: MarkConnectionSyncedRequest,
        execute: ({ userId, provider, syncedAt }) => sql`
          update "telemetry_provider_connections"
          set "last_synced_at" = ${syncedAt}, "updated_at" = ${syncedAt}
          where "user_id" = ${userId} and "provider" = ${provider}
        `,
      });

      const deleteOne = SqlSchema.findAll({
        Request: UserProviderKey,
        Result: Schema.Struct({ id: ProviderConnectionId }),
        execute: ({ userId, provider }) => sql`
          delete from "telemetry_provider_connections"
          where "user_id" = ${userId} and "provider" = ${provider}
          returning "id"
        `,
      });

      return ProviderConnectionStore.of({
        findByUserAndProvider: (userId, provider) =>
          selectOne({ userId, provider }).pipe(
            Effect.map(Option.map(toProviderConnection)),
            Effect.mapError(mapStorageError("findProviderConnection")),
          ),

        listActive: (provider) =>
          selectActive({ provider }).pipe(
            Effect.map((rows) => rows.map(toProviderConnection)),
            Effect.mapError(mapStorageError("listActiveProviderConnections")),
          ),

        upsert: (input: UpsertProviderConnectionInput) =>
          upsertOne(input).pipe(
            Effect.map(toProviderConnection),
            Effect.mapError(mapStorageError("upsertProviderConnection")),
          ),

        updateStatus: (userId, provider, status, updatedAt: DateTime.Utc) =>
          updateOneStatus({ userId, provider, status, updatedAt }).pipe(
            Effect.mapError(mapStorageError("updateProviderConnectionStatus")),
          ),

        markLastSynced: (userId, provider, syncedAt: DateTime.Utc) =>
          markOneSynced({ userId, provider, syncedAt }).pipe(
            Effect.mapError(mapStorageError("markProviderConnectionSynced")),
          ),

        remove: (userId, provider) =>
          deleteOne({ userId, provider }).pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.mapError(mapStorageError("removeProviderConnection")),
          ),
      });
    }),
  ),
};

export const TelemetryDatabaseLayer = Layer.mergeAll(
  TelemetryRepository.layer,
  ProviderConnectionRepository.layer,
);
