import { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day as BodyDay } from "@body-os/domain/body/day";
import { BiaReading, WeighIn } from "@body-os/domain/body/weigh-in";
import { DIAGNOSTIC_RULE_IDS } from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import {
  Activity,
  ActivityId,
  DailyTelemetry,
  DailyTelemetryId,
  Day,
  ExternalActivityId,
} from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics, DailySecondaryMetrics } from "@body-os/domain/telemetry/telemetry";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { evaluateBodyCompositionTrendRule } from "./cross-cutting-rules.ts";
import type { DiagnosticsBodyInput, DiagnosticsTrainingInput } from "./cross-cutting-rules.ts";
import { enumeratePeriod, shiftDay } from "./day-math.ts";
import { evaluateDailyDiagnostics } from "./rules.ts";

const user = UserId.make("user-alice");

const targetDay = Day.make("2026-12-06");

const computedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const squatId = ExerciseId.make("11111111-1111-4111-8111-111111111111");

const benchId = ExerciseId.make("22222222-2222-4222-8222-222222222222");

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

const bench = new Exercise({
  id: benchId,
  name: ExerciseName.make("Wyciskanie leżąc"),
  primaryMuscleGroup: "chest",
  secondaryMuscleGroups: ["triceps"],
  equipment: "barbell",
  builtIn: false,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
});

const defaultSecondary: DailySecondaryMetrics = {
  deepSleepSeconds: 5100,
  lightSleepSeconds: 15500,
  remSleepSeconds: 6400,
  awakeSleepSeconds: 600,
  bodyBatteryHigh: 92,
  bodyBatteryLow: 30,
  bodyBatteryCharged: 65,
  bodyBatteryDrained: 60,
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
    id: DailyTelemetryId.make("33333333-3333-4333-8333-333333333333"),
    userId: user,
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: {
      hrvAverage: 66,
      hrvSamples: [],
      restingHeartRate: 50,
      firstHalfNightHeartRate: 53,
      allDayStress: 24,
      nightStress: 14,
      firstHalfNightStress: 16,
      sleepDurationSeconds: 27000,
      sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T23:00:00.000Z`),
      wakeAt: DateTime.makeUnsafe(`${day}T06:30:00.000Z`),
      skinTemperatureDeviationCelsius: 0,
      respirationRate: 14,
      steps: 10000,
      trainingLoad: 25,
      ...coreOverrides,
    },
    secondaryMetrics: {
      ...defaultSecondary,
      ...secondaryOverrides,
    },
  });

const buildSteadyTelemetry = (
  daysBefore: number,
  target: Day,
  perDay?: (day: Day, offset: number) => Partial<DailyCoreMetrics>,
): Array<DailyTelemetry> => {
  const records: Array<DailyTelemetry> = [];

  for (let offset = daysBefore; offset >= 1; offset -= 1) {
    const day = shiftDay(target, -offset);
    const jitter = offset % 2 === 0 ? 1 : -1;

    const base: Partial<DailyCoreMetrics> = {
      hrvAverage: 66 + jitter * 1.5,
      restingHeartRate: 50 + jitter * 0.5,
      firstHalfNightHeartRate: 53 + jitter * 0.5,
      allDayStress: 24 + jitter * 1.5,
      nightStress: 14 + jitter,
      firstHalfNightStress: 16 + jitter,
      sleepDurationSeconds: 27000 + jitter * 300,
      skinTemperatureDeviationCelsius: jitter * 0.05,
      respirationRate: 14 + jitter * 0.2,
      steps: 10000,
      trainingLoad: 25 + jitter * 5,
    };

    records.push(makeTelemetry(day, perDay ? { ...base, ...perDay(day, offset) } : base));
  }

  return records;
};

const makeSession = (
  idSuffix: string,
  day: Day,
  exercises: ReadonlyArray<{
    readonly exerciseId: ExerciseId;
    readonly sets: ReadonlyArray<LoggedSet>;
  }>,
  perceivedExertion: number | null = null,
): StrengthSession =>
  new StrengthSession({
    id: StrengthSessionId.make(`44444444-4444-4444-8444-4444444444${idSuffix}`),
    day,
    startedAt: null,
    endedAt: null,
    templateId: null,
    note: null,
    exercises,
    status: "confirmed",
    source: "manual",
    titleSnapshot: null,
    telemetryActivityId: null,
    plannedWorkoutId: null,
    perceivedExertion,
    draftReview: null,
    loggedAt: DateTime.makeUnsafe(`${day}T18:00:00.000Z`),
  });

const workingSet = (load: number, reps: number, rir: number | null): LoggedSet => ({
  kind: "working",
  load,
  reps,
  rir,
});

const warmUpSet = (load: number, reps: number, rir: number | null): LoggedSet => ({
  kind: "warmUp",
  load,
  reps,
  rir,
});

const makeWeightTrend = (
  points: ReadonlyArray<{
    readonly day: Day;
    readonly weightKg: number;
    readonly trendKg: number;
    readonly biaReading?: BiaReading | undefined;
  }>,
): ReadonlyArray<WeightTrendPoint> =>
  points.map(
    (point) =>
      new WeightTrendPoint({
        weighIn: new WeighIn({
          takenAt: DateTime.makeUnsafe(`${point.day}T07:00:00.000Z`),
          weightKg: point.weightKg,
          source: "apple-health",
          biaReading: Option.fromUndefinedOr(point.biaReading),
        }),
        trendKg: point.trendKg,
      }),
  );

const makeWaist = (day: Day, centimetres: number): Circumference =>
  new Circumference({
    day: BodyDay.make(day),
    site: "waist",
    centimetres,
  });

const makeActivity = (day: Day, trainingLoad: number): Activity =>
  new Activity({
    id: ActivityId.make("55555555-5555-4555-8555-555555555555"),
    userId: user,
    provider: "garmin",
    externalActivityId: ExternalActivityId.make(`act-${day}`),
    day,
    activityType: "strength_training",
    name: "Trening siłowy",
    startedAt: DateTime.makeUnsafe(`${day}T17:00:00.000Z`),
    endedAt: DateTime.makeUnsafe(`${day}T18:00:00.000Z`),
    durationSeconds: 3600,
    distanceMeters: null,
    averageHeartRate: 138,
    maxHeartRate: 170,
    trainingLoad,
    aerobicTrainingEffect: 2.5,
    anaerobicTrainingEffect: 1.8,
    calories: null,
    hrZone1Seconds: null,
    hrZone2Seconds: null,
    hrZone3Seconds: null,
    hrZone4Seconds: null,
    hrZone5Seconds: null,
    elevationGainMeters: null,
    averagePowerWatts: null,
    rawFitObjectKey: null,
    syncedAt: computedAt,
  });

const runDiagnostics = (overrides: {
  readonly telemetryHistory?: ReadonlyArray<DailyTelemetry>;
  readonly activities?: ReadonlyArray<Activity>;
  readonly body?: DiagnosticsBodyInput;
  readonly training?: DiagnosticsTrainingInput;
}) =>
  evaluateDailyDiagnostics({
    userId: user,
    day: targetDay,
    telemetryHistory: overrides.telemetryHistory ?? [],
    activities: overrides.activities ?? [],
    checkIns: [],
    body: overrides.body,
    training: overrides.training,
    computedAt,
  });

describe("Training Pillar: sustained recovery drop", () => {
  it("does not fire on 2 consecutive depressed recovery days", () => {
    const history = [
      ...buildSteadyTelemetry(30, targetDay, (day) =>
        day === shiftDay(targetDay, -1) ? { hrvAverage: 55, restingHeartRate: 55 } : {},
      ),
      makeTelemetry(targetDay, { hrvAverage: 54, restingHeartRate: 56 }),
    ];

    const result = runDiagnostics({ telemetryHistory: history });

    assert.isUndefined(
      result.assessment.findings.find(
        (finding) => finding.ruleId === DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
      ),
    );
  });

  it("fires on 3 consecutive depressed recovery days with Polish recommendation and source numbers", () => {
    const dropDays = new Set([shiftDay(targetDay, -2), shiftDay(targetDay, -1)]);

    const history = [
      ...buildSteadyTelemetry(30, targetDay, (day) =>
        dropDays.has(day) ? { hrvAverage: 56, restingHeartRate: 55, nightStress: 21 } : {},
      ),
      makeTelemetry(targetDay, { hrvAverage: 54, restingHeartRate: 56, nightStress: 22 }),
    ];

    const result = runDiagnostics({ telemetryHistory: history });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "training");
    assert.include(
      finding.recommendation ?? "",
      "Utrzymaj ciężar, zrób o 25 do 30% mniej serii roboczych",
    );

    const streak = finding.evidence.find((item) => item.signal === "recovery_drop_streak");
    const hrv = finding.evidence.find((item) => item.signal === "hrv");
    const rhr = finding.evidence.find((item) => item.signal === "resting_heart_rate");
    const nightStress = finding.evidence.find((item) => item.signal === "night_stress");

    assert.strictEqual(streak?.value, 3);
    assert.strictEqual(streak?.unit, "days");
    assert.strictEqual(hrv?.value, 54);
    assert.isBelow(hrv?.deviation ?? 0, -1);
    assert.strictEqual(rhr?.value, 56);
    assert.isAbove(rhr?.deviation ?? 0, 1);
    assert.strictEqual(nightStress?.value, 22);
    assert.isAbove(nightStress?.deviation ?? 0, 1);
  });

  it("fires on 3 consecutive depressed days driven by RHR and Night Stress even when HRV is null", () => {
    const dropDays = new Set([shiftDay(targetDay, -2), shiftDay(targetDay, -1)]);

    const history = [
      ...buildSteadyTelemetry(30, targetDay, (day) =>
        dropDays.has(day) ? { hrvAverage: null, restingHeartRate: 55, nightStress: 22 } : {},
      ),
      makeTelemetry(targetDay, { hrvAverage: null, restingHeartRate: 56, nightStress: 23 }),
    ];

    const result = runDiagnostics({ telemetryHistory: history });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
    );

    assert.isDefined(finding);
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "recovery_drop_streak")?.value,
      3,
    );
  });

  it("does not fire when a recovery streak is broken or baseline has fewer than 7 days", () => {
    const broken = [
      ...buildSteadyTelemetry(30, targetDay, (day) =>
        day === shiftDay(targetDay, -3) || day === shiftDay(targetDay, -2)
          ? { hrvAverage: 54 }
          : {},
      ),
      makeTelemetry(targetDay, { hrvAverage: 54 }),
    ];

    const shortBaseline = [
      ...buildSteadyTelemetry(6, targetDay, (day) =>
        day === shiftDay(targetDay, -2) || day === shiftDay(targetDay, -1)
          ? { hrvAverage: 50 }
          : {},
      ),
      makeTelemetry(targetDay, { hrvAverage: 50 }),
    ];

    assert.isUndefined(
      runDiagnostics({ telemetryHistory: broken }).assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
      ),
    );

    assert.isUndefined(
      runDiagnostics({ telemetryHistory: shortBaseline }).assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
      ),
    );
  });
});

describe("Training Pillar: strength plateau / deload signal", () => {
  it("does not fire on 2 stagnant sessions", () => {
    const training: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-28"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1.5)] },
        ]),
        makeSession("02", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1.5)] },
        ]),
      ],
    };

    const result = runDiagnostics({ training });

    assert.isUndefined(
      result.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
      ),
    );
  });

  it("fires on 3 consecutive stagnant sessions at RIR 1.5 with exercise name, dates, e1RM and RIR in evidence", () => {
    const d1 = Day.make("2026-11-20");
    const d2 = Day.make("2026-11-27");
    const d3 = Day.make("2026-12-04");

    const training: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", d1, [
          { exerciseId: squatId, sets: [warmUpSet(60, 5, 4), workingSet(100, 5, 1.5)] },
        ]),
        makeSession("02", d2, [{ exerciseId: squatId, sets: [workingSet(100, 5, 1.5)] }]),
        makeSession("03", d3, [{ exerciseId: squatId, sets: [workingSet(97.5, 5, 1.5)] }]),
      ],
    };

    const result = runDiagnostics({ training });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "training");
    assert.strictEqual(finding.severity, "watch");
    assert.include(finding.verdict, "Przysiad ze sztangą");
    assert.include(finding.recommendation ?? "", "deload");

    const e1rmItems = finding.evidence.filter((item) => item.signal === "e1rm");
    const rirItems = finding.evidence.filter((item) => item.signal === "rir");

    assert.strictEqual(e1rmItems.length, 3);
    assert.strictEqual(rirItems.length, 3);
    assert.include(e1rmItems[0]?.label ?? "", d1);
    assert.include(e1rmItems[1]?.label ?? "", d2);
    assert.include(e1rmItems[2]?.label ?? "", d3);
    assert.strictEqual(e1rmItems[0]?.value, 121.7);
    assert.strictEqual(e1rmItems[1]?.value, 121.7);
    assert.strictEqual(e1rmItems[2]?.value, 118.6);
    assert.deepStrictEqual(
      rirItems.map((item) => item.value),
      [1.5, 1.5, 1.5],
    );
  });

  it("does not fire when RIR is 2.0, when RIR is missing, or when e1RM progresses", () => {
    const rirTwo: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-20"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        ]),
        makeSession("02", Day.make("2026-11-27"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        ]),
        makeSession("03", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        ]),
      ],
    };

    const missingRir: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-20"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, null)] },
        ]),
        makeSession("02", Day.make("2026-11-27"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1)] },
        ]),
        makeSession("03", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1)] },
        ]),
      ],
    };

    const progressing: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-20"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1)] },
        ]),
        makeSession("02", Day.make("2026-11-27"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 1)] },
        ]),
        makeSession("03", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(102.5, 5, 1)] },
        ]),
      ],
    };

    for (const training of [rirTwo, missingRir, progressing]) {
      assert.isUndefined(
        runDiagnostics({ training }).assessment.findings.find(
          (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
        ),
      );
    }
  });

  const squatSessions = (
    sessions: ReadonlyArray<{
      readonly load: number;
      readonly rir?: number;
      readonly exertion?: number;
    }>,
  ): DiagnosticsTrainingInput => ({
    exercises: [squat],
    strengthSessions: sessions.map(({ load, rir, exertion }, index) =>
      makeSession(
        `0${index + 1}`,
        shiftDay(targetDay, (index - sessions.length) * 4),
        [{ exerciseId: squatId, sets: [workingSet(load, 5, rir ?? null)] }],
        exertion ?? null,
      ),
    ),
  });

  const plateauOf = (training: DiagnosticsTrainingInput) =>
    runDiagnostics({ training }).assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
    );

  it("fires on 3 stagnant sessions without RIR when each was rated RPE 7 or more", () => {
    const finding = plateauOf(
      squatSessions([
        { load: 100, exertion: 7 },
        { load: 100, exertion: 8 },
        { load: 100, exertion: 9 },
      ]),
    );

    assert.isDefined(finding);
    assert.include(finding.verdict, "średnie RPE 8,0");
    assert.deepStrictEqual(
      finding.evidence
        .filter((item) => item.signal === "perceived_exertion")
        .map((item) => [item.value, item.unit]),
      [
        [7, "rpe"],
        [8, "rpe"],
        [9, "rpe"],
      ],
    );
  });

  it("does not fire when one of the last 3 sessions was rated below RPE 7, however long it lasts", () => {
    assert.isUndefined(
      plateauOf(
        squatSessions([
          { load: 100, exertion: 8 },
          { load: 100, exertion: 8 },
          { load: 100, exertion: 6 },
          { load: 100, exertion: 8 },
        ]),
      ),
    );
  });

  it("needs 4 stagnant sessions when neither RIR nor RPE is known", () => {
    const three = [{ load: 100 }, { load: 100 }, { load: 100 }];
    const finding = plateauOf(squatSessions([...three, { load: 97.5 }]));

    assert.isUndefined(plateauOf(squatSessions(three)));
    assert.isUndefined(plateauOf(squatSessions([...three, { load: 102.5 }])));
    assert.isDefined(finding);
    assert.include(finding.verdict, "przez 4 kolejne treningi");
    assert.deepStrictEqual(
      finding.evidence.map((item) => item.signal),
      ["e1rm", "e1rm", "e1rm", "e1rm"],
    );
  });

  it("lets RIR decide over RPE when every session has both", () => {
    const session = { load: 100, rir: 3, exertion: 9 };

    assert.isUndefined(plateauOf(squatSessions([session, session, session, session])));
  });

  it("does not take the switch from logging RIR to watch sessions for a stall", () => {
    assert.isUndefined(
      plateauOf(
        squatSessions([
          { load: 100, rir: 3 },
          { load: 102.5, exertion: 8 },
          { load: 102.5, exertion: 8 },
          { load: 105, exertion: 8 },
        ]),
      ),
    );
    assert.isUndefined(
      plateauOf(
        squatSessions([{ load: 100, rir: 3 }, { load: 100 }, { load: 102.5 }, { load: 105 }]),
      ),
    );
  });
});

describe("Body Composition Pillar: textbook cut and excess fat-gain surplus", () => {
  const maintainedStrength: DiagnosticsTrainingInput = {
    exercises: [squat, bench],
    strengthSessions: [
      makeSession("01", Day.make("2026-11-20"), [
        { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        { exerciseId: benchId, sets: [workingSet(80, 5, 2)] },
      ]),
      makeSession("02", Day.make("2026-12-04"), [
        { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        { exerciseId: benchId, sets: [workingSet(80, 5, 2)] },
      ]),
    ],
  };

  it("emits textbook cut inside -0.6..-0.3 kg/week including exact boundaries -0.3 and -0.6", () => {
    for (const weeklyDelta of [-0.3, -0.45, -0.6]) {
      const body: DiagnosticsBodyInput = {
        weightTrend: makeWeightTrend([
          { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
          { day: Day.make("2026-12-05"), weightKg: 82 + weeklyDelta, trendKg: 82 + weeklyDelta },
        ]),
        circumferences: [
          makeWaist(Day.make("2026-11-28"), 86),
          makeWaist(Day.make("2026-12-05"), 85),
        ],
      };

      const result = runDiagnostics({ body, training: maintainedStrength });

      const finding = result.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionTextbookCut,
      );

      assert.isDefined(finding);
      assert.strictEqual(finding.pillar, "body_composition");
      assert.strictEqual(finding.severity, "ok");
      assert.include(finding.title, "Redukcja idzie książkowo");
      assert.strictEqual(
        finding.evidence.find((item) => item.signal === "weight_weekly_change")?.value,
        weeklyDelta,
      );
      assert.strictEqual(
        finding.evidence.find((item) => item.signal === "waist_circumference")?.delta,
        -1,
      );
      assert.isNotEmpty(finding.evidence.filter((item) => item.signal === "e1rm"));
    }
  });

  it("does not emit textbook cut outside -0.6..-0.3 kg/week, when waist grows, or when strength drops broadly", () => {
    const tooSlow: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
        { day: Day.make("2026-12-05"), weightKg: 81.71, trendKg: 81.71 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 86),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const tooFast: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
        { day: Day.make("2026-12-05"), weightKg: 81.39, trendKg: 81.39 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 86),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const waistGrowing: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
        { day: Day.make("2026-12-05"), weightKg: 81.55, trendKg: 81.55 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 86),
        makeWaist(Day.make("2026-12-05"), 86.5),
      ],
    };

    const strengthDropping: DiagnosticsTrainingInput = {
      exercises: [squat, bench],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-20"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
          { exerciseId: benchId, sets: [workingSet(80, 5, 2)] },
        ]),
        makeSession("02", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(90, 5, 2)] },
          { exerciseId: benchId, sets: [workingSet(72, 5, 2)] },
        ]),
      ],
    };

    const validCutBody: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
        { day: Day.make("2026-12-05"), weightKg: 81.55, trendKg: 81.55 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 86),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    for (const input of [
      { body: tooSlow, training: maintainedStrength },
      { body: tooFast, training: maintainedStrength },
      { body: waistGrowing, training: maintainedStrength },
      { body: validCutBody, training: strengthDropping },
    ]) {
      assert.isUndefined(
        runDiagnostics(input).assessment.findings.find(
          (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionTextbookCut,
        ),
      );
    }
  });

  it("emits excess fat-gain surplus on rapid weight gain + waist up + stalled strength", () => {
    const body: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 80, trendKg: 80 },
        { day: Day.make("2026-12-05"), weightKg: 80.5, trendKg: 80.5 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 84),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const result = runDiagnostics({ body, training: maintainedStrength });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionExcessSurplus,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "body_composition");
    assert.strictEqual(finding.severity, "watch");
    assert.include(finding.title, "Nadwyżka idzie głównie w tłuszcz");
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "weight_weekly_change")?.value,
      0.5,
    );
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "waist_circumference")?.delta,
      1,
    );
  });

  it("quotes concrete Calories in both recommendations once Energy Expenditure is known", () => {
    const cut: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 82, trendKg: 82 },
        { day: Day.make("2026-12-05"), weightKg: 81.6, trendKg: 81.6 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 86),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const surplus: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 80, trendKg: 80 },
        { day: Day.make("2026-12-05"), weightKg: 80.5, trendKg: 80.5 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 84),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const textbook = evaluateBodyCompositionTrendRule(targetDay, cut, maintainedStrength, {
      averageIntake: 2338,
      expenditure: 2630,
    });

    const excess = evaluateBodyCompositionTrendRule(targetDay, surplus, maintainedStrength, {
      averageIntake: 2615,
      expenditure: 2180,
    });

    const unknown = evaluateBodyCompositionTrendRule(targetDay, surplus, maintainedStrength);

    assert.strictEqual(
      textbook?.recommendation,
      "Zostań przy około 2 350 kcal dziennie (Twój wydatek to około 2 630 kcal) i przy obecnej objętości treningowej, bo to tempo chroni siłę.",
    );
    assert.strictEqual(
      excess?.recommendation,
      "Zetnij do 2 400 kcal dziennie (teraz średnio 2 615 kcal przy wydatku około 2 180 kcal) albo popraw sen i regenerację, zanim zwiększysz objętość.",
    );
    assert.include(unknown?.recommendation ?? "", "o 150–250 kcal dziennie");
  });

  it("does not emit excess fat-gain surplus when weight gain is moderate or strength is progressing", () => {
    const moderateGainBody: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 80, trendKg: 80 },
        { day: Day.make("2026-12-05"), weightKg: 80.35, trendKg: 80.35 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 84),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const rapidGainBody: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        { day: Day.make("2026-11-28"), weightKg: 80, trendKg: 80 },
        { day: Day.make("2026-12-05"), weightKg: 80.55, trendKg: 80.55 },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 84),
        makeWaist(Day.make("2026-12-05"), 85),
      ],
    };

    const progressingStrength: DiagnosticsTrainingInput = {
      exercises: [squat],
      strengthSessions: [
        makeSession("01", Day.make("2026-11-20"), [
          { exerciseId: squatId, sets: [workingSet(100, 5, 2)] },
        ]),
        makeSession("02", Day.make("2026-12-04"), [
          { exerciseId: squatId, sets: [workingSet(105, 5, 2)] },
        ]),
      ],
    };

    assert.isUndefined(
      runDiagnostics({
        body: moderateGainBody,
        training: maintainedStrength,
      }).assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionExcessSurplus,
      ),
    );

    assert.isUndefined(
      runDiagnostics({
        body: rapidGainBody,
        training: progressingStrength,
      }).assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionExcessSurplus,
      ),
    );
  });
});

describe("Body Composition Pillar: unconscious NEAT compensation", () => {
  const yesterday = shiftDay(targetDay, -1);

  const yesterdayStrength: DiagnosticsTrainingInput = {
    exercises: [squat],
    strengthSessions: [
      makeSession("01", yesterday, [{ exerciseId: squatId, sets: [workingSet(100, 5, 1.5)] }]),
    ],
  };

  it("does not fire on a 19% or 20% steps drop, and fires on a 21% steps drop after a strength session", () => {
    const baseline = buildSteadyTelemetry(14, targetDay);

    const drop19 = runDiagnostics({
      telemetryHistory: [...baseline, makeTelemetry(targetDay, { steps: 8100 })],
      training: yesterdayStrength,
    });

    const drop20 = runDiagnostics({
      telemetryHistory: [...baseline, makeTelemetry(targetDay, { steps: 8000 })],
      training: yesterdayStrength,
    });

    const drop21 = runDiagnostics({
      telemetryHistory: [...baseline, makeTelemetry(targetDay, { steps: 7900 })],
      training: yesterdayStrength,
    });

    assert.isUndefined(
      drop19.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
      ),
    );

    assert.isUndefined(
      drop20.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
      ),
    );

    const finding = drop21.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "body_composition");
    assert.strictEqual(finding.severity, "watch");

    const stepsEvidence = finding.evidence.find((item) => item.signal === "steps");
    const dropEvidence = finding.evidence.find((item) => item.signal === "neat_drop_percent");

    assert.strictEqual(stepsEvidence?.value, 7900);
    assert.strictEqual(stepsEvidence?.baselineMean, 10000);
    assert.strictEqual(stepsEvidence?.sampleCount, 14);
    assert.strictEqual(dropEvidence?.value, 21);
    assert.strictEqual(dropEvidence?.unit, "%");
  });

  it("fires after a high trainingLoad day from activities even without a logged strength session", () => {
    const baseline = buildSteadyTelemetry(14, targetDay);

    const result = runDiagnostics({
      telemetryHistory: [...baseline, makeTelemetry(targetDay, { steps: 7200 })],
      activities: [makeActivity(yesterday, 130)],
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
    );

    assert.isDefined(finding);
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "neat_drop_percent")?.value,
      28,
    );
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "training_load")?.value,
      130,
    );
  });

  it("guards against n < 7 steps baseline and non-training days", () => {
    const tooFewStepsDays = buildSteadyTelemetry(6, targetDay);

    const insufficientResult = runDiagnostics({
      telemetryHistory: [...tooFewStepsDays, makeTelemetry(targetDay, { steps: 5000 })],
      training: yesterdayStrength,
    });

    const restDayResult = runDiagnostics({
      telemetryHistory: [
        ...buildSteadyTelemetry(14, targetDay),
        makeTelemetry(targetDay, { steps: 5000 }),
      ],
    });

    assert.isUndefined(
      insufficientResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
      ),
    );

    assert.isUndefined(
      restDayResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
      ),
    );
  });
});

describe("Cross-cutting guardrails and all 4 pillars", () => {
  it("never triggers any finding from S400 BIA readings or secondary Garmin metrics", () => {
    const steadyDays = enumeratePeriod({
      from: shiftDay(targetDay, -14),
      to: shiftDay(targetDay, -1),
    }).map((day) => makeTelemetry(day));

    const extremeSecondaryToday = makeTelemetry(
      targetDay,
      {},
      {
        deepSleepSeconds: 0,
        lightSleepSeconds: 1000,
        remSleepSeconds: 0,
        awakeSleepSeconds: 9000,
        bodyBatteryHigh: 5,
        bodyBatteryLow: 1,
        bodyBatteryCharged: 2,
        bodyBatteryDrained: 99,
        sleepScore: 10,
      },
    );

    const extremeBiaBody: DiagnosticsBodyInput = {
      weightTrend: makeWeightTrend([
        {
          day: Day.make("2026-11-28"),
          weightKg: 80,
          trendKg: 80,
          biaReading: new BiaReading({
            bodyFatPercent: Option.some(12),
            muscleMassKg: Option.some(70),
            waterPercent: Option.some(62),
          }),
        },
        {
          day: Day.make("2026-12-05"),
          weightKg: 80,
          trendKg: 80,
          biaReading: new BiaReading({
            bodyFatPercent: Option.some(45),
            muscleMassKg: Option.some(30),
            waterPercent: Option.some(25),
          }),
        },
      ]),
      circumferences: [
        makeWaist(Day.make("2026-11-28"), 84),
        makeWaist(Day.make("2026-12-05"), 84),
      ],
    };

    const result = runDiagnostics({
      telemetryHistory: [...steadyDays, extremeSecondaryToday],
      body: extremeBiaBody,
    });

    assert.deepStrictEqual(result.assessment.findings, []);
    assert.strictEqual(result.assessment.overallSeverity, "ok");
    assert.deepStrictEqual(
      result.assessment.pillarStatuses.map((pillar) => pillar.pillar),
      ["health", "well_being", "training", "body_composition"],
    );
  });
});
