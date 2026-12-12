import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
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
import { DateTime, Result } from "effect";

import { enumeratePeriod, shiftDay } from "./day-math.ts";
import { computeExperimentReport, validateExperimentPeriod } from "./experiment-report.ts";

const experimentId = ExperimentId.make("66666666-6666-4666-8666-666666666666");

const startDay = Day.make("2026-11-01");

const endDay = Day.make("2026-11-14");

const createdAt = DateTime.makeUnsafe("2026-10-31T20:00:00.000Z");

const experiment = (
  overrides: {
    readonly targetSignals?: ReadonlyArray<BaselineSignal>;
    readonly status?: ExperimentStatus;
    readonly updatedAt?: DateTime.Utc;
  } = {},
): Experiment =>
  new Experiment({
    id: experimentId,
    intervention: Intervention.make("bez ekranów po 22:00"),
    hypothesis: Hypothesis.make("HRV wzrośnie, bo zasypiam spokojniej"),
    startDay,
    endDay,
    targetSignals: overrides.targetSignals ?? ["hrv"],
    status: overrides.status ?? "active",
    notes: null,
    createdAt,
    updatedAt: overrides.updatedAt ?? createdAt,
  });

const telemetry = (day: Day, overrides: Partial<DailyCoreMetrics>): DailyTelemetry =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("22222222-2222-4222-8222-222222222222"),
    userId: UserId.make("user-alice"),
    day,
    sourceProvider: "garmin",
    syncedAt: createdAt,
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
      sleepOnsetAt: null,
      wakeAt: null,
      skinTemperatureDeviationCelsius: null,
      respirationRate: null,
      steps: null,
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

const span = (from: string, to: string): ReadonlyArray<Day> =>
  enumeratePeriod({ from: Day.make(from), to: Day.make(to) });

const adherence = (day: string, adhered: boolean): ExperimentAdherence =>
  new ExperimentAdherence({
    experimentId,
    day: Day.make(day),
    adhered,
    note: null,
    createdAt,
    updatedAt: createdAt,
  });

const steadyHistory = span("2026-08-01", "2026-12-01").map((day) =>
  telemetry(day, {
    hrvAverage: day >= "2026-11-02" ? 70 : 60,
    steps: day >= "2026-11-01" ? 12_000 : 9_000,
  }),
);

describe("validateExperimentPeriod", () => {
  it("accepts 7 to 90 Days and refuses shorter, longer and reversed Periods", () => {
    const accepts = (to: string) =>
      Result.isSuccess(validateExperimentPeriod(startDay, Day.make(to)));

    assert.isTrue(accepts("2026-11-07"));
    assert.isTrue(accepts("2027-01-29"));
    assert.isFalse(accepts("2026-11-06"));
    assert.isFalse(accepts("2027-01-30"));
    assert.isFalse(accepts("2026-10-25"));
  });

  it("names the limits in the refusal", () => {
    const refused = validateExperimentPeriod(startDay, Day.make("2026-11-03"));

    assert.isTrue(Result.isFailure(refused));

    if (Result.isFailure(refused)) {
      assert.strictEqual(refused.failure.minimumDays, 7);
      assert.strictEqual(refused.failure.maximumDays, 90);
    }
  });
});

describe("computeExperimentReport", () => {
  it("compares the 60 Days before startDay with the Experiment, Nights shifted by one Day", () => {
    const report = computeExperimentReport({
      experiment: experiment({ targetSignals: ["hrv", "steps"] }),
      telemetry: steadyHistory,
      adherence: [],
      today: Day.make("2026-12-01"),
    });

    const [hrv, steps] = report.signals;

    assert.strictEqual(report.baselineFrom, "2026-09-02");
    assert.strictEqual(report.baselineTo, "2026-10-31");
    assert.strictEqual(report.evaluatedFrom, "2026-11-01");
    assert.strictEqual(report.evaluatedTo, "2026-11-14");
    assert.isTrue(report.minimumSampleMet);

    assert.strictEqual(hrv?.status, "ready");
    assert.strictEqual(hrv?.baselineN, 60);
    assert.strictEqual(hrv?.experimentN, 14);
    assert.strictEqual(hrv?.baselineMean, 60);
    assert.strictEqual(hrv?.experimentMean, 70);
    assert.strictEqual(hrv?.delta, 10);
    assert.strictEqual(hrv?.percentDelta, 16.67);

    assert.strictEqual(steps?.baselineMean, 9_000);
    assert.strictEqual(steps?.experimentMean, 12_000);
    assert.strictEqual(steps?.delta, 3_000);
    assert.strictEqual(steps?.percentDelta, 33.33);
  });

  it("evaluates a running Experiment only up to today and flags a short sample", () => {
    const report = computeExperimentReport({
      experiment: experiment(),
      telemetry: steadyHistory.filter((record) => record.day <= "2026-11-05"),
      adherence: [],
      today: Day.make("2026-11-05"),
    });

    const [hrv] = report.signals;

    assert.strictEqual(report.evaluatedTo, "2026-11-05");
    assert.strictEqual(report.adherence.elapsedDays, 5);
    assert.strictEqual(report.adherence.plannedDays, 14);
    assert.strictEqual(hrv?.experimentN, 4);
    assert.strictEqual(hrv?.status, "insufficient_sample");
    assert.isNull(hrv?.experimentMean);
    assert.isNull(hrv?.baselineMean);
    assert.isNull(hrv?.delta);
    assert.isFalse(report.minimumSampleMet);
    assert.include(report.summary, "Za mało danych, by ocenić: HRV nocne.");
  });

  it("needs 7 Days on each side: 7 is enough, 6 is not", () => {
    const nights = (baselineNights: number, experimentNights: number) => [
      ...span("2026-10-01", "2026-11-01")
        .slice(-baselineNights)
        .map((day) => telemetry(day, { hrvAverage: 60 })),
      ...span("2026-11-02", "2026-11-15")
        .slice(0, experimentNights)
        .map((day) => telemetry(day, { hrvAverage: 66 })),
    ];

    const status = (baselineNights: number, experimentNights: number) =>
      computeExperimentReport({
        experiment: experiment(),
        telemetry: nights(baselineNights, experimentNights),
        adherence: [],
        today: Day.make("2026-12-01"),
      }).signals[0]?.status;

    assert.strictEqual(status(7, 7), "ready");
    assert.strictEqual(status(6, 7), "insufficient_sample");
    assert.strictEqual(status(7, 6), "insufficient_sample");
  });

  it("splits out the Days the User kept the Intervention once there are 7 of them", () => {
    const adheredDays = span("2026-11-01", "2026-11-07");

    const history = span("2026-08-01", "2026-12-01").map((day) => {
      const night = shiftDay(day, -1);

      if (night < "2026-11-01") {
        return telemetry(day, { hrvAverage: 60 });
      }

      return telemetry(day, { hrvAverage: adheredDays.includes(night) ? 74 : 66 });
    });

    const logged = [
      ...adheredDays.map((day) => adherence(day, true)),
      adherence("2026-11-08", false),
      adherence("2026-11-09", false),
    ];

    const report = computeExperimentReport({
      experiment: experiment(),
      telemetry: history,
      adherence: logged,
      today: Day.make("2026-12-01"),
    });

    const [hrv] = report.signals;

    assert.strictEqual(hrv?.experimentMean, 70);
    assert.strictEqual(hrv?.adheredN, 7);
    assert.strictEqual(hrv?.adheredMean, 74);
    assert.strictEqual(hrv?.adheredDelta, 14);
    assert.strictEqual(hrv?.adheredPercentDelta, 23.33);
    assert.strictEqual(report.adherence.loggedDays, 9);
    assert.strictEqual(report.adherence.adheredDays, 7);
    assert.strictEqual(report.adherence.adherenceRate, 77.78);
    assert.include(report.summary, "Trzymanie się planu: 7 z 9 zapisanych dni (77,8%).");

    const fewer = computeExperimentReport({
      experiment: experiment(),
      telemetry: history,
      adherence: logged.slice(1),
      today: Day.make("2026-12-01"),
    });

    assert.strictEqual(fewer.signals[0]?.adheredN, 6);
    assert.isNull(fewer.signals[0]?.adheredMean);
    assert.isNull(fewer.signals[0]?.adheredDelta);
  });

  it("gives no Adherence rate before anything is logged", () => {
    const report = computeExperimentReport({
      experiment: experiment(),
      telemetry: steadyHistory,
      adherence: [],
      today: Day.make("2026-12-01"),
    });

    assert.isNull(report.adherence.adherenceRate);
    assert.strictEqual(report.adherence.loggedDays, 0);
    assert.include(report.summary, "Trzymanie się planu: brak wpisów.");
  });

  it("has nothing to evaluate before startDay", () => {
    const report = computeExperimentReport({
      experiment: experiment(),
      telemetry: steadyHistory,
      adherence: [],
      today: Day.make("2026-10-30"),
    });

    assert.isNull(report.evaluatedTo);
    assert.strictEqual(report.adherence.elapsedDays, 0);
    assert.strictEqual(report.signals[0]?.experimentN, 0);
    assert.strictEqual(report.signals[0]?.baselineN, 60);
    assert.isFalse(report.minimumSampleMet);
    assert.include(report.summary, "nie ma jeszcze czego oceniać");
  });

  it("stops evaluating on the Day an Experiment was ended", () => {
    const report = computeExperimentReport({
      experiment: experiment({
        status: "cancelled",
        updatedAt: DateTime.makeUnsafe("2026-11-09T18:00:00.000Z"),
      }),
      telemetry: steadyHistory,
      adherence: [],
      today: Day.make("2026-12-01"),
    });

    assert.strictEqual(report.evaluatedTo, "2026-11-09");
    assert.strictEqual(report.adherence.elapsedDays, 9);
    assert.strictEqual(report.signals[0]?.experimentN, 9);
    assert.include(report.summary, "przerwany");
  });

  it("writes a Polish summary for each Signal with its numbers", () => {
    const report = computeExperimentReport({
      experiment: experiment(),
      telemetry: steadyHistory,
      adherence: [],
      today: Day.make("2026-12-01"),
    });

    assert.strictEqual(
      report.signals[0]?.summary,
      "HRV nocne: średnio 70 ms w trakcie eksperymentu wobec 60 ms przed nim (+10 ms, +16,7%; dni w trakcie: 14, przed: 60).",
    );
    assert.strictEqual(
      report.summary,
      "Eksperyment „bez ekranów po 22:00” trwa: dzień 14 z 14. Trzymanie się planu: brak wpisów. Każdy sygnał ma wystarczającą próbę, liczby poniżej można porównywać.",
    );
  });
});
