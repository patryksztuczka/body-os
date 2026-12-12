import { UserId } from "@body-os/domain/identity/user";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { shiftDay } from "./day-math.ts";
import { mealCutoffLabel, mealCutoffOf, sleepOnsetMinutes } from "./meal-cutoff.ts";

const day = Day.make("2026-12-06");

const HOUR = 60 * 60 * 1000;

const nightWithOnset = (nightDay: Day, onset: string | null) =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("33333333-3333-4333-8333-333333333333"),
    userId: UserId.make("user-alice"),
    day: nightDay,
    sourceProvider: "garmin",
    syncedAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
    payloadHash: null,
    coreMetrics: {
      hrvAverage: null,
      hrvSamples: [],
      restingHeartRate: null,
      firstHalfNightHeartRate: null,
      allDayStress: null,
      nightStress: null,
      firstHalfNightStress: null,
      sleepDurationSeconds: null,
      sleepOnsetAt: onset === null ? null : DateTime.makeUnsafe(onset),
      wakeAt: null,
      skinTemperatureDeviationCelsius: null,
      respirationRate: null,
      steps: null,
      trainingLoad: null,
    },
    secondaryMetrics: {
      deepSleepSeconds: null,
      lightSleepSeconds: null,
      remSleepSeconds: null,
      awakeSleepSeconds: null,
      bodyBatteryHigh: null,
      bodyBatteryLow: null,
      bodyBatteryCharged: null,
      bodyBatteryDrained: null,
      sleepScore: null,
      activeKilocalories: null,
      moderateIntensityMinutes: null,
      vigorousIntensityMinutes: null,
      highStressSeconds: null,
      sleepAwakeCount: null,
    },
  });

const nights = (count: number, onsetTime: (index: number) => string) =>
  Array.from({ length: count }, (_, index) => {
    const nightDay = shiftDay(day, -index);

    return nightWithOnset(nightDay, `${shiftDay(nightDay, -1)}T${onsetTime(index)}.000Z`);
  });

describe("Meal Cutoff", () => {
  it("is the Sleep Onset Baseline less 3 h, rounded to 5 minutes, shown in the User's offset", () => {
    const history = nights(10, (index) => (index % 2 === 0 ? "22:08:00" : "22:12:00"));
    const cutoff = mealCutoffOf(history, day);

    assert.isNotNull(cutoff);
    assert.strictEqual(DateTime.formatIso(cutoff.at), "2026-12-06T19:10:00.000Z");
    assert.strictEqual(DateTime.formatIso(cutoff.sleepOnsetAt), "2026-12-06T22:10:00.000Z");
    assert.strictEqual(cutoff.sampleCount, 10);
    assert.strictEqual(mealCutoffLabel(cutoff, HOUR), "Do 20:10 · 3 h przed snem");
    assert.strictEqual(mealCutoffLabel(cutoff, 2 * HOUR), "Do 21:10 · 3 h przed snem");
  });

  it("handles Sleep Onsets on both sides of midnight", () => {
    const history = [
      ...nights(4, () => "23:40:00"),
      ...nights(8, () => "00:20:00")
        .slice(4)
        .map((record) => nightWithOnset(record.day, `${record.day}T00:20:00.000Z`)),
    ];

    const cutoff = mealCutoffOf(history, day);

    assert.strictEqual(
      cutoff === null ? null : DateTime.formatIso(cutoff.at),
      "2026-12-06T21:00:00.000Z",
    );
  });

  it("needs the Minimum Sample of 7 Nights", () => {
    assert.isNull(
      mealCutoffOf(
        nights(6, () => "22:10:00"),
        day,
      ),
    );
    assert.isNotNull(
      mealCutoffOf(
        nights(7, () => "22:10:00"),
        day,
      ),
    );
  });

  it("ignores a missing Sleep Onset and one more than 12 h from the Night's midnight", () => {
    assert.isNull(sleepOnsetMinutes(nightWithOnset(day, null)));
    assert.isNull(sleepOnsetMinutes(nightWithOnset(day, "2026-12-05T10:00:00.000Z")));
    assert.strictEqual(sleepOnsetMinutes(nightWithOnset(day, "2026-12-05T22:10:00.000Z")), -110);
  });
});
