import { BASELINE_SIGNALS } from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics, DailySecondaryMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import {
  computeBaselineStats,
  computeBaselinesForDay,
  computeDeviation,
  computeEwma,
  computeSleepMidpointMinutes,
} from "./baseline.ts";
import { shiftDay } from "./day-math.ts";

const user = UserId.make("user-alice");

const computedAt = DateTime.makeUnsafe("2026-12-06T03:00:00.000Z");

const defaultCoreMetrics: DailyCoreMetrics = {
  hrvAverage: 65,
  hrvSamples: [],
  restingHeartRate: 50,
  firstHalfNightHeartRate: 52,
  allDayStress: 25,
  nightStress: 14,
  firstHalfNightStress: 16,
  sleepDurationSeconds: 27000,
  sleepOnsetAt: DateTime.makeUnsafe("2026-12-05T23:00:00.000Z"),
  wakeAt: DateTime.makeUnsafe("2026-12-06T06:30:00.000Z"),
  skinTemperatureDeviationCelsius: 0,
  respirationRate: 14,
  steps: 9000,
  trainingLoad: 60,
};

const defaultSecondaryMetrics: DailySecondaryMetrics = {
  deepSleepSeconds: 5000,
  lightSleepSeconds: 15000,
  remSleepSeconds: 6000,
  awakeSleepSeconds: 1000,
  bodyBatteryHigh: 95,
  bodyBatteryLow: 30,
  bodyBatteryCharged: 70,
  bodyBatteryDrained: 65,
  sleepScore: 86,
  activeKilocalories: null,
  moderateIntensityMinutes: null,
  vigorousIntensityMinutes: null,
  highStressSeconds: null,
  sleepAwakeCount: null,
};

const makeTelemetry = (
  day: Day,
  coreOverrides: Partial<DailyCoreMetrics> = {},
  secondaryOverrides: Partial<DailySecondaryMetrics> = {},
): DailyTelemetry =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("11111111-1111-4111-8111-111111111111"),
    userId: user,
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: {
      ...defaultCoreMetrics,
      sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T23:00:00.000Z`),
      wakeAt: DateTime.makeUnsafe(`${day}T06:30:00.000Z`),
      ...coreOverrides,
    },
    secondaryMetrics: {
      ...defaultSecondaryMetrics,
      ...secondaryOverrides,
    },
  });

describe("diagnostics baseline & EWMA math", () => {
  it("computes sample mean, sample standard deviation, and ready status when n >= 7", () => {
    const stats = computeBaselineStats([48, 50, 52, 50, 49, 51, 50]);

    assert.strictEqual(stats.sampleCount, 7);
    assert.strictEqual(stats.status, "ready");
    assert.strictEqual(stats.mean, 50);
    assert.strictEqual(stats.standardDeviation, 1.291);
  });

  it("marks baseline as insufficient_data whenever n < 7", () => {
    const empty = computeBaselineStats([]);
    const single = computeBaselineStats([50]);
    const six = computeBaselineStats([48, 50, 52, 50, 49, 51]);

    assert.strictEqual(empty.status, "insufficient_data");
    assert.isNull(empty.mean);
    assert.isNull(empty.standardDeviation);

    assert.strictEqual(single.status, "insufficient_data");
    assert.strictEqual(single.mean, 50);
    assert.isNull(single.standardDeviation);

    assert.strictEqual(six.status, "insufficient_data");
    assert.strictEqual(six.sampleCount, 6);
    assert.strictEqual(six.mean, 50);
    assert.isNotNull(six.standardDeviation);
  });

  it("handles zero standard deviation cleanly without NaN or Infinity", () => {
    assert.strictEqual(computeDeviation(50, 50, 0), 0);
    assert.isNull(computeDeviation(55, 50, 0));
    assert.isNull(computeDeviation(55, 50, null));
    assert.strictEqual(computeDeviation(54, 50, 2), 2);
  });

  it("computes deterministic EWMA on consecutive days and decays cleanly across missing days", () => {
    const consecutive = computeEwma(
      [
        { day: Day.make("2026-11-01"), value: 50 },
        { day: Day.make("2026-11-02"), value: 60 },
        { day: Day.make("2026-11-03"), value: 60 },
      ],
      { alpha: 0.25 },
    );

    const withGap = computeEwma(
      [
        { day: Day.make("2026-11-01"), value: 50 },
        { day: Day.make("2026-11-05"), value: 60 },
      ],
      { alpha: 0.25 },
    );

    assert.strictEqual(consecutive, 54.375);
    assert.isNotNull(withGap);
    assert.isAbove(withGap, 52.5);
    assert.isBelow(withGap, 60);
    assert.strictEqual(computeEwma([]), null);
    assert.strictEqual(computeEwma([{ day: Day.make("2026-11-01"), value: 42 }]), 42);
  });

  it("sorts out-of-order points and deduplicates same-day entries deterministically", () => {
    const ewma = computeEwma(
      [
        { day: Day.make("2026-11-03"), value: 60 },
        { day: Day.make("2026-11-01"), value: 40 },
        { day: Day.make("2026-11-02"), value: 50 },
      ],
      { alpha: 0.5 },
    );

    assert.strictEqual(ewma, 52.5);
  });

  it("computes sleep midpoint continuously across midnight and rejects invalid intervals", () => {
    const day = Day.make("2026-12-06");

    const normal = computeSleepMidpointMinutes(
      day,
      DateTime.makeUnsafe("2026-12-05T23:00:00.000Z"),
      DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
    );

    const earlyBedtime = computeSleepMidpointMinutes(
      day,
      DateTime.makeUnsafe("2026-12-05T20:00:00.000Z"),
      DateTime.makeUnsafe("2026-12-06T03:00:00.000Z"),
    );

    const invalidReversed = computeSleepMidpointMinutes(
      day,
      DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
      DateTime.makeUnsafe("2026-12-06T06:00:00.000Z"),
    );

    assert.strictEqual(normal, 180);
    assert.strictEqual(earlyBedtime, -30);
    assert.isNull(invalidReversed);
  });

  it("uses strictly the prior 60 days for baseline stats while excluding older rows and today spikes", () => {
    const targetDay = Day.make("2026-12-06");
    const history: Array<DailyTelemetry> = [];

    history.push(makeTelemetry(shiftDay(targetDay, -61), { restingHeartRate: 99 }));

    for (let offset = 10; offset >= 1; offset -= 1) {
      history.push(makeTelemetry(shiftDay(targetDay, -offset), { restingHeartRate: 50 }));
    }

    history.push(makeTelemetry(targetDay, { restingHeartRate: 70 }));

    const baselines = computeBaselinesForDay(user, targetDay, history, computedAt);
    const rhr = baselines.find((item) => item.signal === "resting_heart_rate");

    assert.strictEqual(baselines.length, BASELINE_SIGNALS.length);
    assert.isDefined(rhr);
    assert.strictEqual(rhr.sampleCount, 10);
    assert.strictEqual(rhr.status, "ready");
    assert.strictEqual(rhr.mean, 50);
    assert.strictEqual(rhr.standardDeviation, 0);
    assert.strictEqual(rhr.ewma, 55);
  });

  it("ignores secondaryMetrics completely when computing baselines", () => {
    const targetDay = Day.make("2026-12-06");
    const normalHistory: Array<DailyTelemetry> = [];
    const extremeSecondaryHistory: Array<DailyTelemetry> = [];

    for (let offset = 10; offset >= 0; offset -= 1) {
      const day = shiftDay(targetDay, -offset);
      normalHistory.push(makeTelemetry(day));
      extremeSecondaryHistory.push(
        makeTelemetry(
          day,
          {},
          {
            deepSleepSeconds: 0,
            lightSleepSeconds: 0,
            remSleepSeconds: 0,
            awakeSleepSeconds: 18000,
            bodyBatteryHigh: 5,
            bodyBatteryLow: 1,
            bodyBatteryCharged: 0,
            bodyBatteryDrained: 100,
            sleepScore: 1,
          },
        ),
      );
    }

    const normalBaselines = computeBaselinesForDay(user, targetDay, normalHistory, computedAt);

    const extremeBaselines = computeBaselinesForDay(
      user,
      targetDay,
      extremeSecondaryHistory,
      computedAt,
    );

    assert.deepStrictEqual(extremeBaselines, normalBaselines);
  });
});
