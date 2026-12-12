import { CheckIn, Tag } from "@body-os/domain/context/check-in";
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
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { isFreeDayNight, shiftDay } from "./day-math.ts";
import { evaluateDailyDiagnostics } from "./rules.ts";

const user = UserId.make("user-alice");

const targetDay = Day.make("2026-12-06");

const computedAt = DateTime.makeUnsafe("2026-12-06T03:00:00.000Z");

const baselineCore = (day: Day, overrides: Partial<DailyCoreMetrics> = {}): DailyCoreMetrics => ({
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
  steps: 9000,
  trainingLoad: 50,
  ...overrides,
});

const defaultSecondary: DailySecondaryMetrics = {
  deepSleepSeconds: 5100,
  lightSleepSeconds: 15500,
  remSleepSeconds: 6400,
  awakeSleepSeconds: 600,
  bodyBatteryHigh: 94,
  bodyBatteryLow: 30,
  bodyBatteryCharged: 68,
  bodyBatteryDrained: 64,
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
    id: DailyTelemetryId.make("22222222-2222-4222-8222-222222222222"),
    userId: user,
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: baselineCore(day, coreOverrides),
    secondaryMetrics: {
      ...defaultSecondary,
      ...secondaryOverrides,
    },
  });

const buildSteadyHistory = (
  daysBefore: number,
  target: Day,
  perDayOverrides?: (day: Day, offset: number) => Partial<DailyCoreMetrics>,
): Array<DailyTelemetry> => {
  const records: Array<DailyTelemetry> = [];

  for (let offset = daysBefore; offset >= 1; offset -= 1) {
    const day = shiftDay(target, -offset);
    const jitter = offset % 2 === 0 ? 1 : -1;

    const baseOverrides: Partial<DailyCoreMetrics> = {
      hrvAverage: 66 + jitter * 2,
      restingHeartRate: 50 + jitter * 0.5,
      firstHalfNightHeartRate: 53 + jitter * 0.5,
      allDayStress: 24 + jitter * 2,
      nightStress: 14 + jitter,
      firstHalfNightStress: 16 + jitter,
      sleepDurationSeconds: 27000 + jitter * 300,
      skinTemperatureDeviationCelsius: jitter * 0.05,
      respirationRate: 14 + jitter * 0.2,
      steps: 9000 + jitter * 400,
      trainingLoad: 50 + jitter * 5,
    };

    const overrides =
      perDayOverrides !== undefined
        ? { ...baseOverrides, ...perDayOverrides(day, offset) }
        : baseOverrides;

    records.push(makeTelemetry(day, overrides));
  }

  return records;
};

const makeCheckIn = (day: Day, tags: ReadonlyArray<string>): CheckIn =>
  new CheckIn({
    day,
    tags: tags.map((tag) => Tag.make(tag)),
    energy: null,
    soreness: null,
    note: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

const makeActivity = (day: Day, trainingLoad: number, durationSeconds: number): Activity =>
  new Activity({
    id: ActivityId.make("33333333-3333-4333-8333-333333333333"),
    userId: user,
    provider: "garmin",
    externalActivityId: ExternalActivityId.make(`act-${day}`),
    day,
    activityType: "strength_training",
    name: "Trening siłowy",
    startedAt: DateTime.makeUnsafe(`${day}T09:00:00.000Z`),
    endedAt: DateTime.makeUnsafe(`${day}T10:15:00.000Z`),
    durationSeconds,
    distanceMeters: null,
    averageHeartRate: 128,
    maxHeartRate: 162,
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

describe("diagnostics deterministic rules engine", () => {
  it("never emits false findings when sample size n < 7, even on extreme spikes", () => {
    const history = buildSteadyHistory(6, targetDay);

    history.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 1.4,
        restingHeartRate: 68,
        firstHalfNightHeartRate: 72,
        respirationRate: 18,
        nightStress: 45,
        allDayStress: 60,
        sleepDurationSeconds: 14400,
        sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(targetDay, -1)}T02:00:00.000Z`),
        wakeAt: DateTime.makeUnsafe(`${targetDay}T06:00:00.000Z`),
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [makeCheckIn(shiftDay(targetDay, -1), ["alkohol", "późna kolacja"])],
      computedAt,
    });

    assert.strictEqual(result.assessment.overallSeverity, "ok");
    assert.deepStrictEqual(result.assessment.findings, []);
    assert.strictEqual(result.assessment.insufficientSignals.length, 12);
    assert.isTrue(result.assessment.verdict.includes("Za mało danych"));
  });

  it("handles completely empty telemetry gracefully without errors or findings", () => {
    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: [],
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.strictEqual(result.assessment.overallSeverity, "ok");
    assert.deepStrictEqual(result.assessment.findings, []);
    assert.isTrue(result.assessment.verdict.includes("Brak dzisiejszych pomiarów"));
  });

  it("returns ok with Polish verdict and complete numbers when all core signals are within baseline", () => {
    const history = buildSteadyHistory(14, targetDay);
    history.push(makeTelemetry(targetDay));

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.strictEqual(result.assessment.overallSeverity, "ok");
    assert.deepStrictEqual(result.assessment.findings, []);
    assert.deepStrictEqual(result.assessment.insufficientSignals, []);
    assert.isTrue(result.assessment.verdict.includes("60-dniowej normie"));
    assert.isAbove(result.assessment.evidence.length, 0);
  });

  it("triggers health early infection alert on skin temp >= +0.5 C with elevated RHR or respiration", () => {
    const history = buildSteadyHistory(14, targetDay);

    history.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 0.65,
        restingHeartRate: 56,
        respirationRate: 15.6,
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "health");
    assert.strictEqual(finding.severity, "alert");
    assert.isTrue(finding.verdict.includes("infekcją"));
    assert.isTrue(finding.verdict.includes("tętno spoczynkowe"));
    assert.isTrue(finding.verdict.includes("częstość oddechów"));
    assert.isNotNull(finding.recommendation);

    const tempEvidence = finding.evidence.find(
      (item) => item.signal === "skin_temperature_deviation",
    );

    assert.isDefined(tempEvidence);
    assert.strictEqual(tempEvidence.value, 0.65);
    assert.strictEqual(tempEvidence.sampleCount, 14);
    assert.strictEqual(tempEvidence.unit, "°C");
  });

  it("does not trigger health early infection alert when skin temp is elevated alone or below +0.5 C", () => {
    const historyBelowThreshold = buildSteadyHistory(14, targetDay);
    historyBelowThreshold.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 0.45,
        restingHeartRate: 58,
      }),
    );

    const belowResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: historyBelowThreshold,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const historyTempOnly = buildSteadyHistory(14, targetDay);
    historyTempOnly.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 0.8,
        restingHeartRate: 50,
        respirationRate: 14,
      }),
    );

    const tempOnlyResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: historyTempOnly,
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.isUndefined(
      belowResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
      ),
    );
    assert.isUndefined(
      tempOnlyResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
      ),
    );
  });

  it("triggers nocturnal recovery blockage and names yesterday check-in tags as likely causes", () => {
    const history = buildSteadyHistory(14, targetDay);

    history.push(
      makeTelemetry(targetDay, {
        nightStress: 28,
        firstHalfNightHeartRate: 61,
        restingHeartRate: 54,
        hrvAverage: 48,
      }),
    );

    const yesterday = shiftDay(targetDay, -1);

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [makeCheckIn(yesterday, ["późna kolacja", "alkohol", "sauna"])],
      computedAt,
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "well_being");
    assert.strictEqual(finding.severity, "alert");
    assert.deepStrictEqual<ReadonlyArray<string>>(finding.relatedTags, [
      "późna kolacja",
      "alkohol",
    ]);
    assert.isTrue(finding.verdict.includes("późna kolacja, alkohol"));
    assert.isFalse(finding.verdict.includes("sauna"));
    assert.isDefined(finding.evidence.find((item) => item.signal === "night_stress"));
    assert.isDefined(
      finding.evidence.find((item) => item.signal === "first_half_night_heart_rate"),
    );
  });

  it("detects circadian rhythm drift strictly above Social Jetlag > 60 min (weekday vs weekend and baseline drift)", () => {
    const historyBoundary = buildSteadyHistory(14, targetDay);
    historyBoundary.push(
      makeTelemetry(targetDay, {
        sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(targetDay, -1)}T23:59:00.000Z`),
        wakeAt: DateTime.makeUnsafe(`${targetDay}T07:31:00.000Z`),
      }),
    );

    const boundaryResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: historyBoundary,
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.isUndefined(
      boundaryResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.circadianDrift,
      ),
    );

    const historyShifted = buildSteadyHistory(14, targetDay, (day) => {
      if (isFreeDayNight(day)) {
        return {
          sleepOnsetAt: DateTime.makeUnsafe(`${day}T01:00:00.000Z`),
          wakeAt: DateTime.makeUnsafe(`${day}T08:30:00.000Z`),
        };
      }

      return {};
    });

    historyShifted.push(
      makeTelemetry(targetDay, {
        sleepOnsetAt: DateTime.makeUnsafe(`${targetDay}T01:00:00.000Z`),
        wakeAt: DateTime.makeUnsafe(`${targetDay}T08:30:00.000Z`),
      }),
    );

    const shiftedResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: historyShifted,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const finding = shiftedResult.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.circadianDrift,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.severity, "alert");
    assert.isTrue(finding.verdict.includes("social jetlag"));

    const jetlagEvidence = finding.evidence.find((item) => item.signal === "social_jetlag");
    assert.isDefined(jetlagEvidence);
    assert.isNotNull(jetlagEvidence.value);
    assert.isAbove(jetlagEvidence.value, 60);
  });

  it("accumulates 7-day sleep debt against the 60-day personal sleep baseline", () => {
    const history = buildSteadyHistory(20, targetDay, (_day, offset) =>
      offset <= 6 ? { sleepDurationSeconds: 23400 } : { sleepDurationSeconds: 27000 },
    );

    history.push(makeTelemetry(targetDay, { sleepDurationSeconds: 23400 }));

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.sleepDebt,
    );

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "well_being");
    assert.strictEqual(finding.severity, "alert");
    assert.isTrue(finding.verdict.includes("dług senny"));

    const debtEvidence = finding.evidence.find((item) => item.signal === "sleep_debt_7d");
    assert.isDefined(debtEvidence);
    assert.isNotNull(debtEvidence.value);
    assert.isAbove(debtEvidence.value, 240);
  });

  it("separates elevated all-day stress on non-training days from high training-load days", () => {
    const restDayHistory = buildSteadyHistory(14, targetDay);
    restDayHistory.push(
      makeTelemetry(targetDay, {
        allDayStress: 42,
        trainingLoad: 0,
      }),
    );

    const restResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: restDayHistory,
      activities: [],
      checkIns: [makeCheckIn(targetDay, ["stres praca"])],
      computedAt,
    });

    const nonTrainingFinding = restResult.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.nonTrainingStress,
    );

    assert.isDefined(nonTrainingFinding);
    assert.strictEqual(nonTrainingFinding.severity, "alert");
    assert.isTrue(nonTrainingFinding.verdict.includes("dzień bez treningu"));
    assert.deepStrictEqual<ReadonlyArray<string>>(nonTrainingFinding.relatedTags, ["stres praca"]);

    const heavyTrainingHistory = buildSteadyHistory(14, targetDay);
    heavyTrainingHistory.push(
      makeTelemetry(targetDay, {
        allDayStress: 42,
        trainingLoad: 140,
      }),
    );

    const trainingResult = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: heavyTrainingHistory,
      activities: [makeActivity(targetDay, 140, 4500)],
      checkIns: [],
      computedAt,
    });

    assert.isUndefined(
      trainingResult.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.nonTrainingStress,
      ),
    );

    const trainingStressFinding = trainingResult.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStressLoad,
    );

    assert.isDefined(trainingStressFinding);
    assert.strictEqual(trainingStressFinding.severity, "watch");
    assert.isTrue(trainingStressFinding.verdict.includes("wysokim obciążeniem treningowym"));
  });

  it("prioritizes health alerts ahead of well-being findings when multiple rules fire", () => {
    const history = buildSteadyHistory(14, targetDay);

    history.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 0.7,
        restingHeartRate: 58,
        firstHalfNightHeartRate: 62,
        nightStress: 30,
        allDayStress: 40,
        trainingLoad: 0,
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [makeCheckIn(shiftDay(targetDay, -1), ["alkohol"])],
      computedAt,
    });

    assert.isAbove(result.assessment.findings.length, 1);
    assert.strictEqual(
      result.assessment.findings[0]?.ruleId,
      DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
    );
    assert.strictEqual(result.assessment.overallSeverity, "alert");
    assert.isTrue(result.assessment.verdict.includes("infekcją"));
  });

  it("never triggers false positives from sleep stages, Body Battery, or Sleep Score", () => {
    const history = buildSteadyHistory(14, targetDay);

    history.push(
      makeTelemetry(
        targetDay,
        {},
        {
          deepSleepSeconds: 0,
          lightSleepSeconds: 300,
          remSleepSeconds: 0,
          awakeSleepSeconds: 18000,
          bodyBatteryHigh: 8,
          bodyBatteryLow: 1,
          bodyBatteryCharged: 0,
          bodyBatteryDrained: 100,
          sleepScore: 5,
        },
      ),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.strictEqual(result.assessment.overallSeverity, "ok");
    assert.deepStrictEqual(result.assessment.findings, []);
  });

  it("triggers health early infection on elevated respiration alone even when skin temp baseline is < 7", () => {
    const history = buildSteadyHistory(10, targetDay, () => ({
      skinTemperatureDeviationCelsius: null,
    }));

    history.push(
      makeTelemetry(targetDay, {
        skinTemperatureDeviationCelsius: 0.55,
        restingHeartRate: 50,
        respirationRate: 15.5,
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
    );

    assert.isDefined(finding);
    assert.isTrue(finding.verdict.includes("częstość oddechów"));
    assert.isFalse(finding.verdict.includes("tętno spoczynkowe"));
  });

  it("triggers nocturnal recovery blockage without yesterday check-in and via RHR fallback", () => {
    const history = buildSteadyHistory(14, targetDay, () => ({
      firstHalfNightHeartRate: null,
    }));

    history.push(
      makeTelemetry(targetDay, {
        nightStress: 24,
        firstHalfNightHeartRate: null,
        restingHeartRate: 54,
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    const finding = result.assessment.findings.find(
      (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage,
    );

    assert.isDefined(finding);
    assert.deepStrictEqual(finding.relatedTags, []);
    assert.isTrue(finding.verdict.includes("tętno spoczynkowe"));
    assert.isFalse(finding.verdict.includes("check-inu"));
  });

  it("cancels 7-day sleep debt when catch-up sleep offsets earlier short nights", () => {
    const history = buildSteadyHistory(20, targetDay, (_day, offset) => {
      if (offset <= 3) {
        return { sleepDurationSeconds: 25200 };
      }

      if (offset <= 6) {
        return { sleepDurationSeconds: 29400 };
      }

      return { sleepDurationSeconds: 27000 };
    });

    history.push(makeTelemetry(targetDay, { sleepDurationSeconds: 27000 }));

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [],
      checkIns: [],
      computedAt,
    });

    assert.isUndefined(
      result.assessment.findings.find((item) => item.ruleId === DIAGNOSTIC_RULE_IDS.sleepDebt),
    );
  });

  it("does not misclassify moderate training days as non-training stress or heavy training load", () => {
    const history = buildSteadyHistory(14, targetDay);

    history.push(
      makeTelemetry(targetDay, {
        allDayStress: 38,
        trainingLoad: 55,
      }),
    );

    const result = evaluateDailyDiagnostics({
      userId: user,
      day: targetDay,
      telemetryHistory: history,
      activities: [makeActivity(targetDay, 55, 2400)],
      checkIns: [],
      computedAt,
    });

    assert.isUndefined(
      result.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.nonTrainingStress,
      ),
    );
    assert.isUndefined(
      result.assessment.findings.find(
        (item) => item.ruleId === DIAGNOSTIC_RULE_IDS.trainingStressLoad,
      ),
    );
  });
});
