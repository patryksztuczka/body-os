import { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day as BodyDay } from "@body-os/domain/body/day";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { CheckIn, Energy, Soreness, Tag } from "@body-os/domain/context/check-in";
import { DIAGNOSTIC_RULE_IDS } from "@body-os/domain/diagnostics/diagnostics";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics } from "@body-os/domain/telemetry/telemetry";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { daysBetween, enumeratePeriod, shiftDay } from "./day-math.ts";
import { assemblePeriodDiagnosis, periodDiagnosisTelemetryRange } from "./period-diagnosis.ts";
import type { PeriodDiagnosisInput } from "./period-diagnosis.ts";

const user = UserId.make("user-alice");

const from = Day.make("2026-11-01");

const to = Day.make("2026-11-14");

const computedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const steadyCore = (day: Day): DailyCoreMetrics => {
  const jitter = daysBetween(Day.make("2026-01-01"), day) % 2 === 0 ? 1 : -1;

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
    coreMetrics: { ...steadyCore(day), ...overrides },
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

const history = (
  first: Day,
  last: Day,
  overridesOf: (day: Day) => Partial<DailyCoreMetrics> = () => ({}),
): ReadonlyArray<DailyTelemetry> =>
  enumeratePeriod({ from: first, to: last }).map((day) => telemetry(day, overridesOf(day)));

const checkIn = (
  day: Day,
  tags: ReadonlyArray<string>,
  energy: number | null = null,
  soreness: number | null = null,
) =>
  new CheckIn({
    day,
    tags: tags.map((tag) => Tag.make(tag)),
    energy: energy === null ? null : Energy.make(energy),
    soreness: soreness === null ? null : Soreness.make(soreness),
    note: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const experiment = (id: string, startDay: string, endDay: string): Experiment =>
  new Experiment({
    id: ExperimentId.make(id),
    intervention: Intervention.make("magnez wieczorem"),
    hypothesis: Hypothesis.make("Dłuższy sen"),
    startDay: Day.make(startDay),
    endDay: Day.make(endDay),
    targetSignals: ["hrv"],
    status: "active",
    notes: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const diagnose = (overrides: Partial<PeriodDiagnosisInput>) =>
  assemblePeriodDiagnosis({
    userId: user,
    period: { from, to },
    today: Day.make("2026-12-06"),
    telemetryHistory: [],
    activities: [],
    checkIns: [],
    experiments: [],
    computedAt,
    ...overrides,
  });

const ANOMALY_DAYS: ReadonlySet<string> = new Set(["2026-11-05", "2026-11-09"]);

describe("assemblePeriodDiagnosis", () => {
  it("says there is nothing to judge when the Period has no data", () => {
    const diagnosis = diagnose({});
    const hrv = diagnosis.trends.find((trend) => trend.signal === "hrv");

    assert.strictEqual(diagnosis.days, 14);
    assert.strictEqual(diagnosis.telemetryDays, 0);
    assert.strictEqual(diagnosis.overallSeverity, "ok");
    assert.include(diagnosis.verdict, "Brak pomiarów z zegarka w okresie 2026-11-01 – 2026-11-14");
    assert.deepStrictEqual(diagnosis.findings, []);
    assert.deepStrictEqual(diagnosis.pillarsNotAssessed, []);
    assert.deepStrictEqual(
      diagnosis.pillars.map((pillar) => pillar.pillar),
      ["health", "well_being", "training", "body_composition"],
    );
    assert.deepStrictEqual(diagnosis.body, {
      weighInCount: 0,
      latestWeightTrendKg: null,
      weeklyChangeKg: null,
      waistMeasurementCount: 0,
      latestWaistCm: null,
      waistDeltaCm: null,
    });
    assert.deepStrictEqual(diagnosis.training, {
      strengthSessionCount: 0,
      workingSetCount: 0,
      exercises: [],
    });
    assert.isTrue(diagnosis.dayStatuses.every((day) => day.severity === null));
    assert.strictEqual(hrv?.sampleCount, 0);
    assert.isNull(hrv?.periodMean);
    assert.isNull(hrv?.latestValue);
    assert.strictEqual(hrv?.direction, "insufficient_data");
    assert.strictEqual(hrv?.summary, "HRV nocne: brak pomiarów w tym okresie.");
    assert.deepStrictEqual(diagnosis.tagCorrelations, {
      minimumRequired: 7,
      confirmed: [],
      collecting: [],
    });
    assert.deepStrictEqual(diagnosis.context, {
      checkInDays: 0,
      coverage: 0,
      topTags: [],
      averageEnergy: null,
      energyDays: 0,
      averageSoreness: null,
      sorenessDays: 0,
    });
    assert.deepStrictEqual(diagnosis.experiments, []);
  });

  it("compares the Period with the Baseline of the 60 Days before it, even when data is partial", () => {
    const diagnosis = diagnose({
      telemetryHistory: [
        ...history(shiftDay(from, -60), shiftDay(from, -1)),
        ...history(from, Day.make("2026-11-07"), () => ({ hrvAverage: 76, steps: null })),
      ],
    });

    const hrv = diagnosis.trends.find((trend) => trend.signal === "hrv");
    const steps = diagnosis.trends.find((trend) => trend.signal === "steps");

    assert.strictEqual(diagnosis.telemetryDays, 7);
    assert.strictEqual(hrv?.sampleCount, 7);
    assert.strictEqual(hrv?.latestDay, "2026-11-07");
    assert.strictEqual(hrv?.periodMean, 76);
    assert.strictEqual(hrv?.baselineMean, 66);
    assert.strictEqual(hrv?.baselineSampleCount, 60);
    assert.strictEqual(hrv?.delta, 10);
    assert.strictEqual(hrv?.direction, "higher");
    assert.isNotNull(hrv?.ewma);
    assert.include(hrv?.summary ?? "", "powyżej normy");
    assert.strictEqual(steps?.sampleCount, 0);
    assert.strictEqual(steps?.baselineMean, 9000);
    assert.isNull(steps?.delta);
    assert.deepStrictEqual(
      diagnosis.dayStatuses.map((day) => day.hasTelemetry),
      [true, true, true, true, true, true, true, false, false, false, false, false, false, false],
    );
  });

  it("waits for seven Baseline Days before it calls a Trend", () => {
    const diagnosis = diagnose({ telemetryHistory: history(shiftDay(from, -3), to) });

    const restingHeartRate = diagnosis.trends.find(
      (trend) => trend.signal === "resting_heart_rate",
    );

    assert.strictEqual(restingHeartRate?.baselineSampleCount, 3);
    assert.strictEqual(restingHeartRate?.direction, "insufficient_data");
    assert.isNull(restingHeartRate?.delta);
    assert.include(restingHeartRate?.summary ?? "", "za mało danych z 60 dni przed okresem");
  });

  it("groups the Findings of several anomalous Days by rule", () => {
    const diagnosis = diagnose({
      telemetryHistory: history(shiftDay(from, -60), shiftDay(to, 1), (day) =>
        ANOMALY_DAYS.has(day)
          ? {
              restingHeartRate: 56,
              firstHalfNightHeartRate: 60,
              nightStress: 22,
              hrvAverage: 50,
              skinTemperatureDeviationCelsius: 0.8,
            }
          : {},
      ),
    });

    const health = diagnosis.pillars.find((pillar) => pillar.pillar === "health");

    assert.strictEqual(diagnosis.telemetryDays, 14);
    assert.strictEqual(diagnosis.overallSeverity, "alert");
    assert.deepStrictEqual(
      diagnosis.findings.map((finding) => [
        String(finding.ruleId),
        finding.severity,
        finding.days.map(String),
      ]),
      [
        ["health_early_infection", "alert", ["2026-11-05", "2026-11-09"]],
        ["recovery_nocturnal_blockage", "alert", ["2026-11-05", "2026-11-09"]],
      ],
    );
    assert.isNotEmpty(diagnosis.findings[0]?.latest.evidence ?? []);
    assert.isNotNull(diagnosis.findings[0]?.latest.recommendation);
    assert.strictEqual(health?.severity, "alert");
    assert.strictEqual(health?.findingCount, 2);
    assert.include(health?.verdict ?? "", "(2 dni)");
    assert.include(diagnosis.verdict, "wczesny sygnał infekcji lub stanu zapalnego (2 dni)");
    assert.include(diagnosis.verdict, "Pomiary z zegarka: 14 z 14 dni.");
    assert.deepStrictEqual(
      diagnosis.dayStatuses.flatMap((day) => (day.severity === "alert" ? [day.day] : [])),
      ["2026-11-05", "2026-11-09"],
    );
  });

  it("confirms a Tag Correlation past seven Nights and lists the Tags still collecting", () => {
    const period = { from, to: Day.make("2026-11-16") };
    const tagged = (day: Day) => daysBetween(from, day) % 2 === 0 && day <= "2026-11-13";

    const checkIns = enumeratePeriod({ from, to: Day.make("2026-11-14") }).map((day) =>
      checkIn(
        day,
        [...(tagged(day) ? ["alkohol"] : []), ...(day <= "2026-11-02" ? ["sauna"] : [])],
        tagged(day) ? 2 : 4,
        day <= "2026-11-02" ? 3 : null,
      ),
    );

    const diagnosis = diagnose({
      period,
      checkIns,
      telemetryHistory: history(shiftDay(from, -60), shiftDay(period.to, 1), (day) =>
        day > from ? { nightStress: tagged(shiftDay(day, -1)) ? 22 : 14 } : {},
      ),
    });

    const nightStress = diagnosis.tagCorrelations.confirmed.find(
      (correlation) => correlation.signal === "night_stress",
    );

    assert.strictEqual(nightStress?.tag, "alkohol");
    assert.strictEqual(nightStress?.nWith, 7);
    assert.strictEqual(nightStress?.nWithout, 7);
    assert.strictEqual(nightStress?.delta, 8);
    assert.deepStrictEqual(diagnosis.tagCorrelations.collecting, [
      { tag: Tag.make("sauna"), nWith: 2, nWithout: 12 },
    ]);
    assert.deepStrictEqual(diagnosis.context, {
      checkInDays: 14,
      coverage: 0.88,
      topTags: [
        { tag: Tag.make("alkohol"), days: 7 },
        { tag: Tag.make("sauna"), days: 2 },
      ],
      averageEnergy: 3,
      energyDays: 14,
      averageSoreness: 3,
      sorenessDays: 2,
    });
  });

  it("reports on every Experiment whose Period overlaps the diagnosed one", () => {
    const overlapping = experiment(
      "66666666-6666-4666-8666-666666666666",
      "2026-10-20",
      "2026-11-03",
    );

    const later = experiment("77777777-7777-4777-8777-777777777777", "2026-11-20", "2026-11-30");

    const experiments = [
      {
        experiment: overlapping,
        adherence: [
          new ExperimentAdherence({
            experimentId: overlapping.id,
            day: Day.make("2026-10-21"),
            adhered: true,
            note: null,
            createdAt: computedAt,
            updatedAt: computedAt,
          }),
        ],
      },
    ];

    const range = periodDiagnosisTelemetryRange({ from, to }, experiments);

    const diagnosis = diagnose({
      experiments: [...experiments, { experiment: later, adherence: [] }],
      telemetryHistory: history(range.from, range.to),
    });

    const [report] = diagnosis.experiments;

    assert.deepStrictEqual(range, { from: Day.make("2026-08-21"), to: Day.make("2026-11-15") });
    assert.strictEqual(diagnosis.experiments.length, 1);
    assert.strictEqual(report?.experiment.id, overlapping.id);
    assert.strictEqual(report?.adherence.adheredDays, 1);
    assert.strictEqual(report?.signals[0]?.status, "ready");
    assert.strictEqual(report?.signals[0]?.baselineN, 60);
  });

  it("summarizes Body and Training context and surfaces cross-cutting findings across the Period", () => {
    const squatId = ExerciseId.make("11111111-1111-4111-8111-111111111111");

    const squat = new Exercise({
      id: squatId,
      name: ExerciseName.make("Przysiad ze sztangą"),
      primaryMuscleGroup: "quadriceps",
      secondaryMuscleGroups: ["glutes"],
      equipment: "barbell",
      builtIn: false,
      englishName: null,
      garminCategory: null,
      garminExerciseName: null,
      popular: false,
      favourite: false,
      lastUsedAt: null,
    });

    const sessionOn = (idSuffix: string, day: Day) =>
      new StrengthSession({
        id: StrengthSessionId.make(`44444444-4444-4444-8444-4444444444${idSuffix}`),
        day,
        startedAt: null,
        endedAt: null,
        templateId: null,
        note: null,
        exercises: [
          {
            exerciseId: squatId,
            sets: [
              { kind: "warmUp", load: 60, reps: 5, rir: 4 },
              { kind: "working", load: 100, reps: 5, rir: 1.5 },
              { kind: "working", load: 100, reps: 5, rir: 1.5 },
            ],
          },
        ],
        status: "confirmed",
        source: "manual",
        titleSnapshot: null,
        telemetryActivityId: null,
        plannedWorkoutId: null,
        perceivedExertion: null,
        draftReview: null,
        loggedAt: DateTime.makeUnsafe(`${day}T18:00:00.000Z`),
      });

    const diagnosis = diagnose({
      body: {
        weightTrend: [
          new WeightTrendPoint({
            weighIn: new WeighIn({
              takenAt: DateTime.makeUnsafe("2026-11-05T07:00:00.000Z"),
              weightKg: 82,
              source: "apple-health",
              biaReading: Option.none(),
            }),
            trendKg: 82,
          }),
          new WeightTrendPoint({
            weighIn: new WeighIn({
              takenAt: DateTime.makeUnsafe("2026-11-12T07:00:00.000Z"),
              weightKg: 81.5,
              source: "apple-health",
              biaReading: Option.none(),
            }),
            trendKg: 81.5,
          }),
        ],
        circumferences: [
          new Circumference({ day: BodyDay.make("2026-11-05"), site: "waist", centimetres: 86 }),
          new Circumference({ day: BodyDay.make("2026-11-12"), site: "waist", centimetres: 85 }),
        ],
      },
      training: {
        exercises: [squat],
        strengthSessions: [
          sessionOn("01", Day.make("2026-10-29")),
          sessionOn("02", Day.make("2026-11-05")),
          sessionOn("03", Day.make("2026-11-12")),
        ],
      },
    });

    assert.deepStrictEqual(diagnosis.body, {
      weighInCount: 2,
      latestWeightTrendKg: 81.5,
      weeklyChangeKg: -0.5,
      waistMeasurementCount: 2,
      latestWaistCm: 85,
      waistDeltaCm: -1,
    });
    assert.strictEqual(diagnosis.training.strengthSessionCount, 2);
    assert.strictEqual(diagnosis.training.workingSetCount, 4);
    assert.deepStrictEqual(diagnosis.training.exercises, [
      {
        exerciseId: squatId,
        exerciseName: ExerciseName.make("Przysiad ze sztangą"),
        sessionCount: 2,
        latestE1rm: 121.7,
        e1rmDelta: 0,
        averageRir: 1.5,
      },
    ]);
    assert.isDefined(
      diagnosis.findings.find(
        (finding) => finding.ruleId === DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
      ),
    );
    assert.isDefined(
      diagnosis.findings.find(
        (finding) => finding.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionTextbookCut,
      ),
    );
  });
});
