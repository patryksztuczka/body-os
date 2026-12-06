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
      }),
  );

  it.effect("handles missing payloads and Garmin negative sentinel values cleanly", () =>
    Effect.gen(function* () {
      const summary = yield* Schema.decodeEffect(GarminDailySummaryPayload)({
        totalSteps: 4300,
        restingHeartRate: null,
        averageStressLevel: -1,
        bodyBatteryHighestValue: -2,
      });

      const normalized = normalizeDailyTelemetry({
        day: Day.make("2026-11-11"),
        summary,
        sleep: null,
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
      });

      const activity = normalizeActivity(raw);

      assert.isNotNull(activity);
      assert.strictEqual(activity.externalActivityId, "19876543210");
      assert.strictEqual(activity.day, "2026-11-10");
      assert.strictEqual(activity.activityType, "running");
      assert.strictEqual(activity.trainingLoad, 158.4);
      assert.strictEqual(activity.aerobicTrainingEffect, 3.9);
      assert.strictEqual(activity.anaerobicTrainingEffect, 1.6);
      assert.isNotNull(activity.endedAt);
      assert.isTrue(
        DateTime.Equivalence(activity.endedAt, DateTime.makeUnsafe("2026-11-10T07:30:00.000Z")),
      );
    }),
  );
});
