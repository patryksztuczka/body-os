import { CheckIn, Energy, Tag } from "@body-os/domain/context/check-in";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import type { ExperimentStatus } from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { assembleDailyCockpit } from "./daily-cockpit.ts";
import type { DailyCockpitInput, ExperimentWithAdherence } from "./daily-cockpit.ts";
import { daysBetween, enumeratePeriod, shiftDay } from "./day-math.ts";

const user = UserId.make("user-alice");

const targetDay = Day.make("2026-12-06");

const computedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const steadyCore = (day: Day, offset: number): DailyCoreMetrics => {
  const jitter = offset % 2 === 0 ? 1 : -1;

  return {
    hrvAverage: 66 + jitter * 2,
    hrvSamples: [],
    restingHeartRate: 50 + jitter * 0.5,
    firstHalfNightHeartRate: 53 + jitter * 0.5,
    allDayStress: 24 + jitter * 2,
    nightStress: 14 + jitter,
    firstHalfNightStress: 16 + jitter,
    sleepDurationSeconds: 27_000,
    sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T23:00:00.000Z`),
    wakeAt: DateTime.makeUnsafe(`${day}T06:30:00.000Z`),
    skinTemperatureDeviationCelsius: 0,
    respirationRate: 14,
    steps: 9_000,
    trainingLoad: 10,
  };
};

const telemetry = (day: Day, overrides: Partial<DailyCoreMetrics> = {}): DailyTelemetry =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("22222222-2222-4222-8222-222222222222"),
    userId: user,
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: { ...steadyCore(day, daysBetween(Day.make("2026-01-01"), day)), ...overrides },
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

const steadyHistory = (from: Day, to: Day): ReadonlyArray<DailyTelemetry> =>
  enumeratePeriod({ from, to }).map((day) => telemetry(day));

const checkIn = (day: Day, tags: ReadonlyArray<string> = [], energy: number | null = null) =>
  new CheckIn({
    day,
    tags: tags.map((tag) => Tag.make(tag)),
    energy: energy === null ? null : Energy.make(energy),
    soreness: null,
    note: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const experiment = (
  id: string,
  startDay: string,
  endDay: string,
  status: ExperimentStatus = "active",
): Experiment =>
  new Experiment({
    id: ExperimentId.make(id),
    intervention: Intervention.make("bez ekranów po 22:00"),
    hypothesis: Hypothesis.make("HRV wzrośnie"),
    startDay: Day.make(startDay),
    endDay: Day.make(endDay),
    targetSignals: ["hrv"],
    status,
    notes: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const adherence = (experimentId: ExperimentId, day: Day, adhered: boolean) =>
  new ExperimentAdherence({
    experimentId,
    day,
    adhered,
    note: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const cockpitOf = (overrides: Partial<DailyCockpitInput>) =>
  assembleDailyCockpit({
    userId: user,
    day: targetDay,
    telemetryHistory: [],
    activities: [],
    checkIns: [],
    experiments: [],
    computedAt,
    ...overrides,
  });

const anomalousNight = (day: Day) =>
  telemetry(day, {
    restingHeartRate: 56,
    firstHalfNightHeartRate: 60,
    nightStress: 22,
    hrvAverage: 50,
    skinTemperatureDeviationCelsius: 0.8,
  });

describe("assembleDailyCockpit", () => {
  it("answers with no data without inventing a number", () => {
    const cockpit = cockpitOf({});

    assert.strictEqual(cockpit.headline, "Brak danych z zegarka");
    assert.strictEqual(cockpit.overallSeverity, "ok");
    assert.deepStrictEqual(cockpit.findings, []);
    assert.deepStrictEqual(
      cockpit.facts.map((fact) => [fact.label, fact.value, fact.direction, fact.summary]),
      [
        ["Sen", null, "insufficient_data", "Brak pomiaru"],
        ["Stres nocny", null, "insufficient_data", "Brak pomiaru"],
        ["Tętno spoczynkowe", null, "insufficient_data", "Brak pomiaru"],
      ],
    );
    assert.deepStrictEqual(cockpit.checkIn, { logged: false, checkIn: null });
    assert.deepStrictEqual(cockpit.experiments, []);
    assert.deepStrictEqual(cockpit.pillarsNotAssessed, []);
    assert.deepStrictEqual(
      cockpit.pillars.map((pillar) => pillar.pillar),
      ["health", "well_being", "training", "body_composition"],
    );
    assert.isTrue(cockpit.evidence.every((item) => item.value === null));
    assert.deepStrictEqual(
      cockpit.dayStrip.map((day) => [day.day, day.completeness, day.severity]),
      enumeratePeriod({ from: Day.make("2026-11-30"), to: targetDay }).map((day) => [day, 0, null]),
    );
  });

  it("shows the measured values while the Baseline is still short of seven Days", () => {
    const cockpit = cockpitOf({
      telemetryHistory: [
        telemetry(Day.make("2026-12-04")),
        telemetry(Day.make("2026-12-05"), { hrvAverage: null, respirationRate: null }),
        telemetry(targetDay),
      ],
      checkIns: [checkIn(Day.make("2026-12-05"))],
    });

    const [sleep] = cockpit.facts;

    assert.strictEqual(cockpit.headline, "Zbieramy Twoją normę");
    assert.strictEqual(sleep?.value, 450);
    assert.strictEqual(sleep?.unit, "min");
    assert.isNull(sleep?.baselineMean);
    assert.strictEqual(sleep?.direction, "insufficient_data");
    assert.strictEqual(sleep?.summary, "Zbieramy Twoją normę");
    assert.include(cockpit.insufficientSignals, "hrv");
    assert.deepStrictEqual(
      cockpit.dayStrip.slice(-3).map((day) => [day.completeness, day.hasCheckIn]),
      [
        [0.86, false],
        [0.71, true],
        [0.86, false],
      ],
    );
  });

  it("puts the most severe of several Findings first and explains each headline fact", () => {
    const cockpit = cockpitOf({
      telemetryHistory: [
        ...steadyHistory(shiftDay(targetDay, -66), shiftDay(targetDay, -1)),
        anomalousNight(targetDay),
      ],
      checkIns: [checkIn(shiftDay(targetDay, -1), ["alkohol"]), checkIn(targetDay, [], 2)],
    });

    const [sleep, nightStress, restingHeartRate] = cockpit.facts;
    const restingEvidence = cockpit.evidence.find((item) => item.signal === "resting_heart_rate");

    assert.strictEqual(cockpit.overallSeverity, "alert");
    assert.strictEqual(cockpit.headline, "Wczesny sygnał infekcji lub stanu zapalnego");
    assert.strictEqual(cockpit.verdict, cockpit.findings[0]?.verdict);
    assert.deepStrictEqual(
      cockpit.findings.map((finding) => [finding.pillar, finding.severity]),
      [
        ["health", "alert"],
        ["well_being", "alert"],
      ],
    );
    assert.deepStrictEqual(cockpit.findings[1]?.relatedTags, [Tag.make("alkohol")]);
    assert.strictEqual(sleep?.summary, "W Twojej normie");
    assert.strictEqual(nightStress?.direction, "higher");
    assert.strictEqual(nightStress?.summary, "Powyżej normy (+8 pkt)");
    assert.strictEqual(restingHeartRate?.value, 56);
    assert.strictEqual(restingHeartRate?.baselineMean, 50);
    assert.strictEqual(restingHeartRate?.summary, "Powyżej normy (+6 bpm)");
    assert.strictEqual(restingEvidence?.sampleCount, 60);
    assert.strictEqual(restingEvidence?.windowDays, 60);
    assert.isNotNull(restingEvidence?.ewma);
    assert.strictEqual(cockpit.checkIn.checkIn?.energy, 2);
    assert.isTrue(cockpit.checkIn.logged);
    assert.deepStrictEqual(
      cockpit.dayStrip.map((day) => day.severity),
      ["ok", "ok", "ok", "ok", "ok", "ok", "alert"],
    );
    assert.deepStrictEqual(
      cockpit.dayStrip.map((day) => day.completeness),
      [0.86, 0.86, 0.86, 0.86, 0.86, 1, 1],
    );
  });

  it("lists only the active Experiments that cover the Day, with that Day's Adherence", () => {
    const running = experiment("66666666-6666-4666-8666-666666666666", "2026-12-01", "2026-12-14");
    const fresh = experiment("77777777-7777-4777-8777-777777777777", "2026-12-06", "2026-12-12");
    const future = experiment("88888888-8888-4888-8888-888888888888", "2026-12-07", "2026-12-20");

    const ended = experiment(
      "99999999-9999-4999-8999-999999999999",
      "2026-12-01",
      "2026-12-10",
      "cancelled",
    );

    const experiments: ReadonlyArray<ExperimentWithAdherence> = [
      {
        experiment: running,
        adherence: [
          adherence(running.id, Day.make("2026-12-05"), false),
          adherence(running.id, targetDay, true),
        ],
      },
      { experiment: fresh, adherence: [] },
      { experiment: future, adherence: [] },
      { experiment: ended, adherence: [] },
    ];

    const cockpit = cockpitOf({ experiments });

    assert.deepStrictEqual(
      cockpit.experiments.map((entry) => [
        entry.experiment.id,
        entry.dayOfExperiment,
        entry.plannedDays,
        entry.adherence?.adhered ?? null,
      ]),
      [
        [running.id, 6, 14, true],
        [fresh.id, 1, 7, null],
      ],
    );
  });
});
