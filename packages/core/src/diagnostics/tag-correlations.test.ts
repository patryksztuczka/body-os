import { CheckIn, Tag } from "@body-os/domain/context/check-in";
import { UserId } from "@body-os/domain/identity/user";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { enumeratePeriod, shiftDay } from "./day-math.ts";
import { computeTagCorrelations } from "./tag-correlations.ts";

const alkohol = Tag.make("alkohol");

const sauna = Tag.make("sauna");

const loggedAt = DateTime.makeUnsafe("2026-12-01T08:00:00.000Z");

const checkIn = (day: Day, tags: ReadonlyArray<Tag>): CheckIn =>
  new CheckIn({
    day,
    tags,
    energy: null,
    soreness: null,
    note: null,
    createdAt: loggedAt,
    updatedAt: loggedAt,
  });

const telemetry = (day: Day, overrides: Partial<DailyCoreMetrics> = {}): DailyTelemetry =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("22222222-2222-4222-8222-222222222222"),
    userId: UserId.make("user-alice"),
    day,
    sourceProvider: "garmin",
    syncedAt: loggedAt,
    payloadHash: null,
    coreMetrics: {
      hrvAverage: 60,
      hrvSamples: [],
      restingHeartRate: 50,
      firstHalfNightHeartRate: 53,
      allDayStress: 25,
      nightStress: 14,
      firstHalfNightStress: 16,
      sleepDurationSeconds: 27_000,
      sleepOnsetAt: null,
      wakeAt: null,
      skinTemperatureDeviationCelsius: 0,
      respirationRate: 14,
      steps: 9_000,
      trainingLoad: null,
      ...overrides,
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

const days = (count: number): ReadonlyArray<Day> =>
  enumeratePeriod({
    from: Day.make("2026-11-01"),
    to: shiftDay(Day.make("2026-11-01"), count - 1),
  });

interface Scenario {
  readonly checkIns: ReadonlyArray<CheckIn>;
  readonly telemetry: ReadonlyArray<DailyTelemetry>;
}

const scenario = (
  taggedCount: number,
  untaggedCount: number,
  nightAfter: (tagged: boolean, index: number) => Partial<DailyCoreMetrics> | null,
): Scenario => {
  const all = days(taggedCount + untaggedCount);
  const checkIns: Array<CheckIn> = [];
  const nights: Array<DailyTelemetry> = [];

  all.forEach((day, index) => {
    const tagged = index < taggedCount;
    const overrides = nightAfter(tagged, index);

    checkIns.push(checkIn(day, tagged ? [alkohol] : []));

    if (overrides !== null) {
      nights.push(telemetry(shiftDay(day, 1), overrides));
    }
  });

  return { checkIns, telemetry: nights };
};

const find = (
  correlations: ReturnType<typeof computeTagCorrelations>,
  tag: Tag,
  signal: string,
) => {
  const found = correlations.find((entry) => entry.tag === tag && entry.signal === signal);

  assert.isDefined(found);

  return found;
};

describe("computeTagCorrelations", () => {
  it("lines a Tag on Day D up with the Night that ends on Day D + 1", () => {
    const all = days(14);
    const checkIns = all.map((day, index) => checkIn(day, index % 2 === 0 ? [alkohol] : []));

    const nights = all.map((day, index) =>
      telemetry(shiftDay(day, 1), { nightStress: index % 2 === 0 ? 20 : 14 }),
    );

    const stress = find(
      computeTagCorrelations({ checkIns, telemetry: nights }),
      alkohol,
      "night_stress",
    );

    assert.strictEqual(stress.status, "ready");
    assert.strictEqual(stress.nWith, 7);
    assert.strictEqual(stress.nWithout, 7);
    assert.strictEqual(stress.meanWith, 20);
    assert.strictEqual(stress.meanWithout, 14);
    assert.strictEqual(stress.delta, 6);
    assert.strictEqual(stress.percentDelta, 42.86);
  });

  it("ignores the Tag Day's own telemetry, which belongs to the Night before it", () => {
    const everyOtherDay = days(28).filter((_, index) => index % 2 === 0);
    const checkIns = everyOtherDay.map((day, index) => checkIn(day, index < 7 ? [alkohol] : []));
    const sameDay = everyOtherDay.map((day) => telemetry(day, { nightStress: 40 }));

    const stress = find(
      computeTagCorrelations({ checkIns, telemetry: sameDay }),
      alkohol,
      "night_stress",
    );

    assert.strictEqual(stress.nWith, 0);
    assert.strictEqual(stress.nWithout, 0);
    assert.strictEqual(stress.status, "insufficient_sample");
  });

  it("reports 7 Nights on both sides as ready and 6 on either side as insufficient", () => {
    const night = (tagged: boolean) => ({ nightStress: tagged ? 21 : 14 });

    const ready = computeTagCorrelations(scenario(7, 7, night));
    const sixWith = computeTagCorrelations(scenario(6, 20, night));
    const sixWithout = computeTagCorrelations(scenario(20, 6, night));

    assert.strictEqual(find(ready, alkohol, "night_stress").status, "ready");

    for (const correlations of [sixWith, sixWithout]) {
      const stress = find(correlations, alkohol, "night_stress");

      assert.strictEqual(stress.status, "insufficient_sample");
      assert.strictEqual(stress.minimumRequired, 7);
      assert.isNull(stress.meanWith);
      assert.isNull(stress.meanWithout);
      assert.isNull(stress.delta);
      assert.isNull(stress.percentDelta);
      assert.include(stress.summary, "za mało danych");
    }

    assert.strictEqual(find(sixWith, alkohol, "night_stress").nWith, 6);
    assert.strictEqual(find(sixWith, alkohol, "night_stress").nWithout, 20);
    assert.strictEqual(find(sixWithout, alkohol, "night_stress").nWith, 20);
    assert.strictEqual(find(sixWithout, alkohol, "night_stress").nWithout, 6);
  });

  it("counts only the Nights the watch recorded, per Signal", () => {
    const correlations = computeTagCorrelations(
      scenario(8, 8, (tagged, index) => {
        if (index === 0) {
          return null;
        }

        return { hrvAverage: tagged && index < 3 ? null : 60, nightStress: tagged ? 20 : 14 };
      }),
    );

    const stress = find(correlations, alkohol, "night_stress");
    const hrv = find(correlations, alkohol, "hrv");

    assert.strictEqual(stress.nWith, 7);
    assert.strictEqual(stress.status, "ready");
    assert.strictEqual(hrv.nWith, 5);
    assert.strictEqual(hrv.nWithout, 8);
    assert.strictEqual(hrv.status, "insufficient_sample");
  });

  it("leaves Days without a Check-in out of both sides", () => {
    const base = scenario(7, 7, (tagged) => ({ nightStress: tagged ? 20 : 14 }));

    const extraNights = days(30)
      .slice(14)
      .map((day) => telemetry(shiftDay(day, 1), { nightStress: 50 }));

    const correlations = computeTagCorrelations({
      checkIns: base.checkIns,
      telemetry: [...base.telemetry, ...extraNights],
    });

    const stress = find(correlations, alkohol, "night_stress");

    assert.strictEqual(stress.nWithout, 7);
    assert.strictEqual(stress.meanWithout, 14);
  });

  it("reports no difference when every Night has the same value", () => {
    const correlations = computeTagCorrelations(scenario(7, 7, () => ({ nightStress: 14 })));
    const stress = find(correlations, alkohol, "night_stress");

    assert.strictEqual(stress.status, "ready");
    assert.strictEqual(stress.delta, 0);
    assert.strictEqual(stress.percentDelta, 0);
    assert.include(stress.summary, "bez różnicy");
  });

  it("gives no percent change when the Nights without the Tag average zero", () => {
    const correlations = computeTagCorrelations(
      scenario(7, 7, (tagged) => ({ nightStress: tagged ? 5 : 0 })),
    );

    const stress = find(correlations, alkohol, "night_stress");

    assert.strictEqual(stress.delta, 5);
    assert.isNull(stress.percentDelta);
  });

  it("returns nothing without Check-ins and only insufficient samples without telemetry", () => {
    assert.deepStrictEqual(computeTagCorrelations({ checkIns: [], telemetry: [] }), []);

    const correlations = computeTagCorrelations({
      checkIns: days(14).map((day) => checkIn(day, [alkohol])),
      telemetry: [],
    });

    assert.strictEqual(correlations.length, 4);

    for (const correlation of correlations) {
      assert.strictEqual(correlation.status, "insufficient_sample");
      assert.strictEqual(correlation.nWith, 0);
      assert.strictEqual(correlation.nWithout, 0);
    }
  });

  it("measures each Signal on its own and orders by Tag, then Signal", () => {
    const all = days(21);

    const checkIns = all.map((day, index) =>
      checkIn(day, index < 7 ? [alkohol] : index < 14 ? [sauna] : []),
    );

    const nights = all.map((day, index) =>
      telemetry(
        shiftDay(day, 1),
        index < 7
          ? {
              nightStress: 24,
              hrvAverage: 45,
              restingHeartRate: 56,
              sleepDurationSeconds: 24_000,
            }
          : { nightStress: 14, hrvAverage: 60, restingHeartRate: 50, sleepDurationSeconds: 27_000 },
      ),
    );

    const correlations = computeTagCorrelations({ checkIns, telemetry: nights });

    assert.deepStrictEqual(
      correlations.map((entry) => `${entry.tag}/${entry.signal}`),
      [
        "alkohol/night_stress",
        "alkohol/hrv",
        "alkohol/resting_heart_rate",
        "alkohol/sleep_duration",
        "sauna/night_stress",
        "sauna/hrv",
        "sauna/resting_heart_rate",
        "sauna/sleep_duration",
      ],
    );

    assert.strictEqual(find(correlations, alkohol, "night_stress").delta, 10);
    assert.strictEqual(find(correlations, alkohol, "hrv").delta, -15);
    assert.strictEqual(find(correlations, alkohol, "hrv").percentDelta, -25);
    assert.strictEqual(find(correlations, alkohol, "resting_heart_rate").delta, 6);
    assert.strictEqual(find(correlations, alkohol, "sleep_duration").delta, -50);
    assert.strictEqual(find(correlations, alkohol, "sleep_duration").nWithout, 14);
    assert.strictEqual(find(correlations, sauna, "hrv").meanWith, 60);
    assert.strictEqual(find(correlations, sauna, "hrv").meanWithout, 52.5);
  });

  it("writes a Polish summary with the numbers behind it", () => {
    const correlations = computeTagCorrelations(
      scenario(7, 14, (tagged) => ({ nightStress: tagged ? 20 : 14 })),
    );

    assert.strictEqual(
      find(correlations, alkohol, "night_stress").summary,
      "Stres nocny po dniach z tagiem „alkohol”: średnio 20 pkt wobec 14 pkt bez niego (+6 pkt, +42,9%; nocy z tagiem: 7, bez: 14).",
    );
  });
});
