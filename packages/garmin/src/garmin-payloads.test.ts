import { Day } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";

import {
  GarminActivityPayload,
  GarminDailySummaryPayload,
  GarminHrvPayload,
  GarminSleepDataPayload,
  normalizeActivity,
  normalizeDailyTelemetry,
} from "./garmin-payloads.ts";

describe("garmin-payloads", () => {
  it.effect(
    "normalizes a full Epix 2 Pro day including 1st-half night breakdown and HRV samples",
    () =>
      Effect.gen(function* () {
        const sleepStart = DateTime.makeUnsafe("2026-11-09T23:00:00.000Z").epochMilliseconds;
        const sleepEnd = DateTime.makeUnsafe("2026-11-10T07:00:00.000Z").epochMilliseconds;

        const summary = yield* Schema.decodeEffect(GarminDailySummaryPayload)({
          totalSteps: 11240,
          restingHeartRate: 47,
          averageStressLevel: 26,
          bodyBatteryHighestValue: 95,
          bodyBatteryLowestValue: 31,
          bodyBatteryChargedValue: 64,
          bodyBatteryDrainedValue: 59,
          activeKilocalories: 642.4,
          moderateIntensityMinutes: 45,
          vigorousIntensityMinutes: 22,
          highStressDuration: 3600,
        });

        const sleep = yield* Schema.decodeEffect(GarminSleepDataPayload)({
          dailySleepDTO: {
            sleepTimeSeconds: 27600,
            sleepStartTimestampGMT: sleepStart,
            sleepEndTimestampGMT: sleepEnd,
            deepSleepSeconds: 5200,
            lightSleepSeconds: 15800,
            remSleepSeconds: 6600,
            awakeSleepSeconds: 1200,
            awakeCount: 3,
            avgSleepStress: 14,
            averageRespirationValue: 13.6,
            sleepScores: { overall: { value: 87 } },
          },
          avgSkinTempDeviationC: 0.35,
          sleepHeartRate: [
            { startGMT: sleepStart + 1_800_000, value: 54 },
            { startGMT: sleepStart + 5_400_000, value: 50 },
            { startGMT: sleepStart + 18_000_000, value: 44 },
          ],
          sleepStress: [
            { startGMT: sleepStart + 1_800_000, value: 22 },
            { startGMT: sleepStart + 5_400_000, value: 18 },
            { startGMT: sleepStart + 18_000_000, value: 8 },
          ],
        });

        const hrv = yield* Schema.decodeEffect(GarminHrvPayload)({
          hrvSummary: { lastNightAvg: 68 },
          hrvReadings: [
            { hrvValue: 61, readingTimeGMT: "2026-11-10T00:15:00.0" },
            { hrvValue: 75, readingTimeGMT: "2026-11-10T04:15:00.0" },
          ],
        });

        const normalized = normalizeDailyTelemetry({
          day: Day.make("2026-11-10"),
          summary,
          sleep,
          hrv,
          dailyTrainingLoad: 135,
          payloadHash: "abc123",
        });

        assert.strictEqual(normalized.coreMetrics.hrvAverage, 68);
        assert.strictEqual(normalized.coreMetrics.hrvSamples.length, 2);
        assert.strictEqual(normalized.coreMetrics.restingHeartRate, 47);
        assert.strictEqual(normalized.coreMetrics.firstHalfNightHeartRate, 52);
        assert.strictEqual(normalized.coreMetrics.firstHalfNightStress, 20);
        assert.strictEqual(normalized.coreMetrics.allDayStress, 26);
        assert.strictEqual(normalized.coreMetrics.nightStress, 14);
        assert.strictEqual(normalized.coreMetrics.sleepDurationSeconds, 27600);
        assert.strictEqual(normalized.coreMetrics.skinTemperatureDeviationCelsius, 0.35);
        assert.strictEqual(normalized.coreMetrics.respirationRate, 13.6);
        assert.strictEqual(normalized.coreMetrics.steps, 11240);
        assert.strictEqual(normalized.coreMetrics.trainingLoad, 135);
        assert.strictEqual(normalized.secondaryMetrics.deepSleepSeconds, 5200);
        assert.strictEqual(normalized.secondaryMetrics.bodyBatteryHigh, 95);
        assert.strictEqual(normalized.secondaryMetrics.sleepScore, 87);
        assert.strictEqual(normalized.secondaryMetrics.activeKilocalories, 642);
        assert.strictEqual(normalized.secondaryMetrics.moderateIntensityMinutes, 45);
        assert.strictEqual(normalized.secondaryMetrics.vigorousIntensityMinutes, 22);
        assert.strictEqual(normalized.secondaryMetrics.highStressSeconds, 3600);
        assert.strictEqual(normalized.secondaryMetrics.sleepAwakeCount, 3);
      }),
  );

  it.effect("handles missing payloads and Garmin negative sentinel values cleanly", () =>
    Effect.gen(function* () {
      const summary = yield* Schema.decodeEffect(GarminDailySummaryPayload)({
        totalSteps: 4300,
        restingHeartRate: null,
        averageStressLevel: -1,
        bodyBatteryHighestValue: -2,
        activeKilocalories: -10,
        moderateIntensityMinutes: -1,
        vigorousIntensityMinutes: null,
        highStressDuration: -5,
      });

      const sleep = yield* Schema.decodeEffect(GarminSleepDataPayload)({
        dailySleepDTO: {
          awakeCount: -1,
        },
      });

      const normalized = normalizeDailyTelemetry({
        day: Day.make("2026-11-11"),
        summary,
        sleep,
        hrv: null,
        dailyTrainingLoad: null,
        payloadHash: null,
      });

      assert.strictEqual(normalized.coreMetrics.steps, 4300);
      assert.isNull(normalized.coreMetrics.allDayStress);
      assert.isNull(normalized.coreMetrics.hrvAverage);
      assert.deepStrictEqual(normalized.coreMetrics.hrvSamples, []);
      assert.isNull(normalized.coreMetrics.firstHalfNightHeartRate);
      assert.isNull(normalized.coreMetrics.skinTemperatureDeviationCelsius);
      assert.isNull(normalized.secondaryMetrics.bodyBatteryHigh);
      assert.isNull(normalized.secondaryMetrics.sleepScore);
      assert.isNull(normalized.secondaryMetrics.activeKilocalories);
      assert.isNull(normalized.secondaryMetrics.moderateIntensityMinutes);
      assert.isNull(normalized.secondaryMetrics.vigorousIntensityMinutes);
      assert.isNull(normalized.secondaryMetrics.highStressSeconds);
      assert.isNull(normalized.secondaryMetrics.sleepAwakeCount);

      const omitted = normalizeDailyTelemetry({
        day: Day.make("2026-11-12"),
        summary: null,
        sleep: null,
        hrv: null,
        dailyTrainingLoad: null,
        payloadHash: null,
      });

      assert.isNull(omitted.secondaryMetrics.activeKilocalories);
      assert.isNull(omitted.secondaryMetrics.moderateIntensityMinutes);
      assert.isNull(omitted.secondaryMetrics.vigorousIntensityMinutes);
      assert.isNull(omitted.secondaryMetrics.highStressSeconds);
      assert.isNull(omitted.secondaryMetrics.sleepAwakeCount);
    }),
  );

  it.effect("normalizes a Garmin activity with computed endedAt and training effects", () =>
    Effect.gen(function* () {
      const raw = yield* Schema.decodeEffect(GarminActivityPayload)({
        activityId: 19876543210,
        activityName: "Threshold Intervals",
        activityType: { typeKey: "running" },
        startTimeLocal: "2026-11-10 07:30:00",
        startTimeGMT: "2026-11-10 06:30:00",
        duration: 3600,
        distance: 11200,
        averageHR: 162,
        maxHR: 181,
        activityTrainingLoad: 158.4,
        aerobicTrainingEffect: 3.9,
        anaerobicTrainingEffect: 1.6,
        calories: 785.5,
        hrTimeInZone_1: 120.4,
        hrTimeInZone_2: 540.2,
        hrTimeInZone_3: 1100.8,
        hrTimeInZone_4: 1500.6,
        hrTimeInZone_5: 338,
        elevationGain: 145.5,
        avgPower: 312.5,
      });

      const activity = normalizeActivity(raw);

      assert.isNotNull(activity);
      assert.strictEqual(activity.externalActivityId, "19876543210");
      assert.strictEqual(activity.day, "2026-11-10");
      assert.strictEqual(activity.activityType, "running");
      assert.strictEqual(activity.trainingLoad, 158.4);
      assert.strictEqual(activity.aerobicTrainingEffect, 3.9);
      assert.strictEqual(activity.anaerobicTrainingEffect, 1.6);
      assert.strictEqual(activity.calories, 785.5);
      assert.strictEqual(activity.hrZone1Seconds, 120.4);
      assert.strictEqual(activity.hrZone2Seconds, 540.2);
      assert.strictEqual(activity.hrZone3Seconds, 1100.8);
      assert.strictEqual(activity.hrZone4Seconds, 1500.6);
      assert.strictEqual(activity.hrZone5Seconds, 338);
      assert.strictEqual(activity.elevationGainMeters, 145.5);
      assert.strictEqual(activity.averagePowerWatts, 312.5);
      assert.isNotNull(activity.endedAt);
      assert.isTrue(
        DateTime.Equivalence(activity.endedAt, DateTime.makeUnsafe("2026-11-10T07:30:00.000Z")),
      );
    }),
  );

  it.effect("normalizes omitted, negative, and zero-power activity metrics to null", () =>
    Effect.gen(function* () {
      const negativeRaw = yield* Schema.decodeEffect(GarminActivityPayload)({
        activityId: 19876543211,
        startTimeLocal: "2026-11-11 07:30:00",
        startTimeGMT: "2026-11-11 06:30:00",
        calories: -1,
        hrTimeInZone_1: -5,
        hrTimeInZone_2: 0,
        hrTimeInZone_3: null,
        hrTimeInZone_5: -2,
        elevationGain: -10,
        avgPower: 0,
      });

      const negativeActivity = normalizeActivity(negativeRaw);

      assert.isNotNull(negativeActivity);
      assert.isNull(negativeActivity.calories);
      assert.isNull(negativeActivity.hrZone1Seconds);
      assert.strictEqual(negativeActivity.hrZone2Seconds, 0);
      assert.isNull(negativeActivity.hrZone3Seconds);
      assert.isNull(negativeActivity.hrZone4Seconds);
      assert.isNull(negativeActivity.hrZone5Seconds);
      assert.isNull(negativeActivity.elevationGainMeters);
      assert.isNull(negativeActivity.averagePowerWatts);

      const omittedRaw = yield* Schema.decodeEffect(GarminActivityPayload)({
        activityId: 19876543212,
        startTimeLocal: "2026-11-12 07:30:00",
        startTimeGMT: "2026-11-12 06:30:00",
        avgPower: -25,
      });

      const omittedActivity = normalizeActivity(omittedRaw);

      assert.isNotNull(omittedActivity);
      assert.isNull(omittedActivity.calories);
      assert.isNull(omittedActivity.hrZone1Seconds);
      assert.isNull(omittedActivity.hrZone2Seconds);
      assert.isNull(omittedActivity.hrZone3Seconds);
      assert.isNull(omittedActivity.hrZone4Seconds);
      assert.isNull(omittedActivity.hrZone5Seconds);
      assert.isNull(omittedActivity.elevationGainMeters);
      assert.isNull(omittedActivity.averagePowerWatts);
    }),
  );
});
