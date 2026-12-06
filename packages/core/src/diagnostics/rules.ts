import type { CheckIn } from "@body-os/domain/context/check-in";
import { Tag } from "@body-os/domain/context/check-in";
import {
  BASELINE_SIGNALS,
  BASELINE_WINDOW_DAYS,
  DIAGNOSTIC_RULE_IDS,
  Finding,
  MINIMUM_SAMPLE,
} from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  EvidenceItem,
  Pillar,
  PillarAssessment,
  Severity,
} from "@body-os/domain/diagnostics/diagnostics";
import type { UserId } from "@body-os/domain/identity/user";
import type { Activity, DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import type { DateTime } from "effect";

import {
  SIGNAL_METADATA,
  computeBaselinesForDay,
  computeDeviation,
  extractCoreSignalValue,
  round2,
} from "./baseline.ts";
import type { BaselineRecord } from "./baseline.ts";
import {
  caloriesAdviceOf,
  EMPTY_BODY_INPUT,
  EMPTY_TRAINING_INPUT,
  evaluateBodyCompositionNeatCompensationRule,
  evaluateBodyCompositionTrendRule,
  evaluateTrainingRecoveryDropRule,
  evaluateTrainingStrengthPlateauRule,
} from "./cross-cutting-rules.ts";
import type { DiagnosticsBodyInput, DiagnosticsTrainingInput } from "./cross-cutting-rules.ts";
import { isFreeDayNight, shiftDay } from "./day-math.ts";
import { assembleEnergyBalance } from "./energy-balance.ts";
import {
  EMPTY_NUTRITION_INPUT,
  evaluateLateMealRule,
  evaluateLowProteinRule,
  evaluatePaceDriftRule,
  lateMealBefore,
} from "./nutrition-rules.ts";
import type { DiagnosticsNutritionInput, LateMealOnDay } from "./nutrition-rules.ts";

const SKIN_TEMP_INFECTION_DELTA_CELSIUS = 0.5;

const RHR_MIN_ELEVATION_BPM = 3;

const RESPIRATION_MIN_ELEVATION_BRPM = 1;

const NIGHT_STRESS_MIN_ELEVATION_PTS = 4;

const ALL_DAY_STRESS_MIN_ELEVATION_PTS = 5;

const ALL_DAY_STRESS_ALERT_DELTA_PTS = 10;

const SOCIAL_JETLAG_THRESHOLD_MINUTES = 60;

const SOCIAL_JETLAG_ALERT_MINUTES = 90;

const SOCIAL_JETLAG_MIN_WORK_NIGHTS = 5;

const SOCIAL_JETLAG_MIN_FREE_NIGHTS = 2;

const SLEEP_DEBT_WINDOW_DAYS = 7;

const SLEEP_DEBT_MIN_RECORDED_NIGHTS = 3;

const SLEEP_DEBT_WATCH_MINUTES = 120;

const SLEEP_DEBT_ALERT_MINUTES = 240;

const NON_TRAINING_MAX_LOAD = 15;

const SUBSTANTIAL_ACTIVITY_DURATION_SECONDS = 1200;

const TRAINING_LOAD_MIN_ELEVATION = 20;

const HIGH_TRAINING_LOAD_FALLBACK = 100;

const NOCTURNAL_DISRUPTOR_TAGS: ReadonlyArray<Tag> = [
  Tag.make("późna kolacja"),
  Tag.make("alkohol"),
  Tag.make("kofeina >15:00"),
  Tag.make("stres praca"),
  Tag.make("ekrany"),
];

const WORK_STRESS_TAG = Tag.make("stres praca");

const LATE_DINNER_TAG = Tag.make("późna kolacja");

const NO_FOOD_ENTRIES: LateMealOnDay = { hasFoodEntries: false, cause: null };

const SEVERITY_RANK: Readonly<Record<Severity, number>> = {
  ok: 0,
  watch: 1,
  alert: 2,
};

const PILLAR_RANK: Readonly<Record<Pillar, number>> = {
  health: 4,
  well_being: 3,
  training: 2,
  body_composition: 1,
};

const EVALUATED_PILLARS: ReadonlyArray<Pillar> = [
  "health",
  "well_being",
  "training",
  "body_composition",
];

const DAILY_EVIDENCE_SIGNALS: ReadonlyArray<BaselineSignal> = [
  "hrv",
  "resting_heart_rate",
  "first_half_night_heart_rate",
  "night_stress",
  "all_day_stress",
  "sleep_duration",
  "sleep_midpoint",
  "skin_temperature_deviation",
  "respiration_rate",
  "steps",
  "training_load",
];

export interface DailyAssessmentRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly overallSeverity: Severity;
  readonly verdict: string;
  readonly pillarStatuses: ReadonlyArray<PillarAssessment>;
  readonly findings: ReadonlyArray<Finding>;
  readonly evidence: ReadonlyArray<EvidenceItem>;
  readonly insufficientSignals: ReadonlyArray<BaselineSignal>;
  readonly computedAt: DateTime.Utc;
}

export interface EvaluateDailyDiagnosticsInput {
  readonly userId: UserId;
  readonly day: Day;
  readonly telemetryHistory: ReadonlyArray<DailyTelemetry>;
  readonly activities: ReadonlyArray<Activity>;
  readonly checkIns: ReadonlyArray<CheckIn>;
  readonly body?: DiagnosticsBodyInput | undefined;
  readonly training?: DiagnosticsTrainingInput | undefined;
  readonly nutrition?: DiagnosticsNutritionInput | undefined;
  readonly computedAt: DateTime.Utc;
}

export interface EvaluatedDailyDiagnostics {
  readonly baselines: ReadonlyArray<BaselineRecord>;
  readonly assessment: DailyAssessmentRecord;
}

const formatPolishNumber = (value: number, decimals: number): string =>
  value.toFixed(decimals).replace(".", ",");

const formatSignedPolishNumber = (value: number, decimals: number): string => {
  const prefix = value > 0 ? "+" : "";

  return `${prefix}${formatPolishNumber(value, decimals)}`;
};

const formatPolishDuration = (minutes: number): string => {
  const rounded = Math.round(Math.abs(minutes));
  const hours = Math.floor(rounded / 60);
  const remainingMinutes = rounded % 60;

  if (hours === 0) {
    return `${remainingMinutes} min`;
  }

  if (remainingMinutes === 0) {
    return `${hours} h`;
  }

  return `${hours} h ${remainingMinutes} min`;
};

const baselineMapOf = (
  baselines: ReadonlyArray<BaselineRecord>,
): ReadonlyMap<BaselineSignal, BaselineRecord> => {
  const map = new Map<BaselineSignal, BaselineRecord>();

  for (const baseline of baselines) {
    map.set(baseline.signal, baseline);
  }

  return map;
};

const isReadyBaseline = (
  baseline: BaselineRecord | undefined,
): baseline is BaselineRecord & { readonly mean: number } =>
  baseline !== undefined && baseline.status === "ready" && baseline.mean !== null;

const isElevatedAboveBaseline = (
  value: number | null,
  baseline: BaselineRecord | undefined,
  minDelta: number,
  sdMultiplier: number = 1,
): boolean => {
  if (value === null || !isReadyBaseline(baseline)) {
    return false;
  }

  const sdComponent =
    baseline.standardDeviation !== null ? baseline.standardDeviation * sdMultiplier : 0;

  return value - baseline.mean >= Math.max(sdComponent, minDelta);
};

const buildSignalEvidence = (
  signal: BaselineSignal,
  value: number | null,
  baseline: BaselineRecord | undefined,
): EvidenceItem => {
  const meta = SIGNAL_METADATA[signal];
  const ready = isReadyBaseline(baseline);
  const baselineMean = baseline?.mean ?? null;
  const baselineStandardDeviation = baseline?.standardDeviation ?? null;

  const delta = value !== null && ready ? round2(value - baseline.mean) : null;

  const deviation =
    value !== null && ready
      ? computeDeviation(value, baseline.mean, baselineStandardDeviation)
      : null;

  return {
    signal,
    label: meta.label,
    value,
    baselineMean,
    baselineStandardDeviation,
    ewma: baseline?.ewma ?? null,
    deviation,
    delta,
    sampleCount: baseline?.sampleCount ?? 0,
    minimumSample: baseline?.minimumSample ?? MINIMUM_SAMPLE,
    windowDays: baseline?.windowDays ?? BASELINE_WINDOW_DAYS,
    unit: meta.unit,
  };
};

const maxSeverity = (left: Severity, right: Severity): Severity =>
  SEVERITY_RANK[left] >= SEVERITY_RANK[right] ? left : right;

const highestSeverityOf = (findings: ReadonlyArray<Finding>): Severity => {
  let highest: Severity = "ok";

  for (const finding of findings) {
    highest = maxSeverity(highest, finding.severity);
  }

  return highest;
};

export const evaluateHealthEarlyInfectionRule = (
  todayTelemetry: DailyTelemetry | undefined,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): Finding | null => {
  if (todayTelemetry === undefined) {
    return null;
  }

  const skinTemp = extractCoreSignalValue(todayTelemetry, "skin_temperature_deviation");

  if (skinTemp === null) {
    return null;
  }

  const skinTempBaseline = baselines.get("skin_temperature_deviation");

  const effectiveTempDelta = isReadyBaseline(skinTempBaseline)
    ? round2(skinTemp - skinTempBaseline.mean)
    : round2(skinTemp);

  if (effectiveTempDelta < SKIN_TEMP_INFECTION_DELTA_CELSIUS) {
    return null;
  }

  const restingHeartRate = extractCoreSignalValue(todayTelemetry, "resting_heart_rate");
  const rhrBaseline = baselines.get("resting_heart_rate");
  const rhrElevated = isElevatedAboveBaseline(restingHeartRate, rhrBaseline, RHR_MIN_ELEVATION_BPM);

  const respirationRate = extractCoreSignalValue(todayTelemetry, "respiration_rate");
  const respirationBaseline = baselines.get("respiration_rate");

  const respirationElevated = isElevatedAboveBaseline(
    respirationRate,
    respirationBaseline,
    RESPIRATION_MIN_ELEVATION_BRPM,
  );

  if (!rhrElevated && !respirationElevated) {
    return null;
  }

  const confirmingParts: Array<string> = [];

  if (rhrElevated) {
    confirmingParts.push("tętno spoczynkowe");
  }

  if (respirationElevated) {
    confirmingParts.push("częstość oddechów w nocy");
  }

  const evidence: Array<EvidenceItem> = [
    buildSignalEvidence("skin_temperature_deviation", skinTemp, skinTempBaseline),
  ];

  if (restingHeartRate !== null || rhrBaseline !== undefined) {
    evidence.push(buildSignalEvidence("resting_heart_rate", restingHeartRate, rhrBaseline));
  }

  if (respirationRate !== null || respirationBaseline !== undefined) {
    evidence.push(buildSignalEvidence("respiration_rate", respirationRate, respirationBaseline));
  }

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
    pillar: "health",
    severity: "alert",
    title: "Wczesny sygnał infekcji lub stanu zapalnego",
    verdict: `Organizm prawdopodobnie walczy z infekcją: nocna temperatura skóry wzrosła o ${formatSignedPolishNumber(effectiveTempDelta, 1)}°C, a ${confirmingParts.join(" i ")} przekracza Twoją 60-dniową normę.`,
    recommendation:
      "Odpuść dziś ciężki trening, zadbaj o sen i nawodnienie oraz obserwuj samopoczucie.",
    relatedTags: [],
    evidence,
  });
};

export const evaluateNocturnalRecoveryBlockageRule = (
  todayTelemetry: DailyTelemetry | undefined,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
  yesterdayCheckIn: CheckIn | undefined,
  yesterdayFood: LateMealOnDay = NO_FOOD_ENTRIES,
): Finding | null => {
  if (todayTelemetry === undefined) {
    return null;
  }

  const nightStress = extractCoreSignalValue(todayTelemetry, "night_stress");
  const nightStressBaseline = baselines.get("night_stress");

  const nightStressElevated = isElevatedAboveBaseline(
    nightStress,
    nightStressBaseline,
    NIGHT_STRESS_MIN_ELEVATION_PTS,
  );

  const firstHalfStress = extractCoreSignalValue(todayTelemetry, "first_half_night_stress");
  const firstHalfStressBaseline = baselines.get("first_half_night_stress");

  const firstHalfStressElevated = isElevatedAboveBaseline(
    firstHalfStress,
    firstHalfStressBaseline,
    NIGHT_STRESS_MIN_ELEVATION_PTS,
  );

  if (!nightStressElevated && !firstHalfStressElevated) {
    return null;
  }

  const firstHalfHr = extractCoreSignalValue(todayTelemetry, "first_half_night_heart_rate");
  const firstHalfHrBaseline = baselines.get("first_half_night_heart_rate");

  const firstHalfHrElevated = isElevatedAboveBaseline(
    firstHalfHr,
    firstHalfHrBaseline,
    RHR_MIN_ELEVATION_BPM,
  );

  const restingHr = extractCoreSignalValue(todayTelemetry, "resting_heart_rate");
  const restingHrBaseline = baselines.get("resting_heart_rate");

  const restingHrElevated = isElevatedAboveBaseline(
    restingHr,
    restingHrBaseline,
    RHR_MIN_ELEVATION_BPM,
  );

  if (!firstHalfHrElevated && !restingHrElevated) {
    return null;
  }

  const yesterdayTags = yesterdayCheckIn?.tags ?? [];
  const matchedTags: Array<Tag> = [];

  for (const disruptor of NOCTURNAL_DISRUPTOR_TAGS) {
    const answeredByFoodEntries = disruptor === LATE_DINNER_TAG && yesterdayFood.hasFoodEntries;

    if (yesterdayTags.includes(disruptor) && !answeredByFoodEntries) {
      matchedTags.push(disruptor);
    }
  }

  const causes: ReadonlyArray<string> =
    yesterdayFood.cause === null ? matchedTags : [...matchedTags, yesterdayFood.cause];

  const evidence: Array<EvidenceItem> = [];

  if (nightStressElevated) {
    evidence.push(buildSignalEvidence("night_stress", nightStress, nightStressBaseline));
  } else {
    evidence.push(
      buildSignalEvidence("first_half_night_stress", firstHalfStress, firstHalfStressBaseline),
    );
  }

  if (firstHalfHrElevated) {
    evidence.push(
      buildSignalEvidence("first_half_night_heart_rate", firstHalfHr, firstHalfHrBaseline),
    );
  }

  if (restingHrElevated || !firstHalfHrElevated) {
    evidence.push(buildSignalEvidence("resting_heart_rate", restingHr, restingHrBaseline));
  }

  const hrv = extractCoreSignalValue(todayTelemetry, "hrv");
  const hrvBaseline = baselines.get("hrv");
  let hrvDepressed = false;

  if (hrv !== null && isReadyBaseline(hrvBaseline)) {
    const hrvEvidence = buildSignalEvidence("hrv", hrv, hrvBaseline);
    evidence.push(hrvEvidence);
    hrvDepressed = hrvEvidence.deviation !== null && hrvEvidence.deviation <= -1;
  }

  const maxElevatedDeviation = evidence.reduce((highest, item) => {
    if (item.signal === "hrv" || item.deviation === null) {
      return highest;
    }

    return Math.max(highest, item.deviation);
  }, 0);

  const severity: Severity = maxElevatedDeviation >= 1.5 || hrvDepressed ? "alert" : "watch";

  const heartRatePhrase = firstHalfHrElevated
    ? "tętno w pierwszej połowie nocy"
    : "tętno spoczynkowe";

  const causeSuffix =
    causes.length > 0
      ? ` Najbardziej prawdopodobne przyczyny z wczoraj: ${causes.join(", ")}.`
      : "";

  const recommendation =
    causes.length > 0
      ? `Dziś ogranicz czynniki z wczoraj (${causes.join(", ")}) i zostaw minimum 3 godziny spokojnego wyciszenia przed snem.`
      : "Zadbaj dziś o lżejszą kolację na 3 godziny przed snem i spokojne wyciszenie wieczorem.";

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage,
    pillar: "well_being",
    severity,
    title: "Blokada nocnej regeneracji",
    verdict: `Nocna regeneracja była zablokowana: stres nocny i ${heartRatePhrase} były wyraźnie powyżej Twojej normy.${causeSuffix}`,
    recommendation,
    relatedTags: matchedTags,
    evidence,
  });
};

export const evaluateCircadianDriftRule = (
  targetDay: Day,
  todayTelemetry: DailyTelemetry | undefined,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): Finding | null => {
  const midpointBaseline = baselines.get("sleep_midpoint");

  if (!isReadyBaseline(midpointBaseline)) {
    return null;
  }

  const windowFrom = shiftDay(targetDay, -(BASELINE_WINDOW_DAYS - 1));
  const workMidpoints: Array<number> = [];
  const freeMidpoints: Array<number> = [];

  for (const record of telemetryHistory) {
    if (record.day < windowFrom || record.day > targetDay) {
      continue;
    }

    const midpoint = extractCoreSignalValue(record, "sleep_midpoint");

    if (midpoint === null) {
      continue;
    }

    if (isFreeDayNight(record.day)) {
      freeMidpoints.push(midpoint);
    } else {
      workMidpoints.push(midpoint);
    }
  }

  let weekdayWeekendShift: number | null = null;

  if (
    workMidpoints.length >= SOCIAL_JETLAG_MIN_WORK_NIGHTS &&
    freeMidpoints.length >= SOCIAL_JETLAG_MIN_FREE_NIGHTS
  ) {
    const workMean = workMidpoints.reduce((sum, item) => sum + item, 0) / workMidpoints.length;
    const freeMean = freeMidpoints.reduce((sum, item) => sum + item, 0) / freeMidpoints.length;
    weekdayWeekendShift = round2(Math.abs(freeMean - workMean));
  }

  const todayMidpoint =
    todayTelemetry !== undefined ? extractCoreSignalValue(todayTelemetry, "sleep_midpoint") : null;

  const todayDrift =
    todayMidpoint !== null ? round2(Math.abs(todayMidpoint - midpointBaseline.mean)) : null;

  const socialJetlagMinutes = round2(Math.max(weekdayWeekendShift ?? 0, todayDrift ?? 0));

  if (socialJetlagMinutes <= SOCIAL_JETLAG_THRESHOLD_MINUTES) {
    return null;
  }

  const severity: Severity = socialJetlagMinutes > SOCIAL_JETLAG_ALERT_MINUTES ? "alert" : "watch";

  const jetlagEvidence: EvidenceItem = {
    signal: "social_jetlag",
    label: SIGNAL_METADATA.social_jetlag.label,
    value: socialJetlagMinutes,
    baselineMean: 0,
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    delta: socialJetlagMinutes,
    sampleCount: midpointBaseline.sampleCount,
    minimumSample: midpointBaseline.minimumSample,
    windowDays: midpointBaseline.windowDays,
    unit: "min",
  };

  const midpointEvidence = buildSignalEvidence("sleep_midpoint", todayMidpoint, midpointBaseline);

  const shiftDescription =
    weekdayWeekendShift !== null && weekdayWeekendShift > SOCIAL_JETLAG_THRESHOLD_MINUTES
      ? `różnica środka snu między dniami roboczymi a wolnymi wynosi ${Math.round(weekdayWeekendShift)} min`
      : `środek ostatniego snu przesunął się o ${Math.round(socialJetlagMinutes)} min względem Twojej 60-dniowej normy`;

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.circadianDrift,
    pillar: "well_being",
    severity,
    title: "Rozjechany rytm snu",
    verdict: `Rytm snu jest rozjechany: social jetlag wynosi ${Math.round(socialJetlagMinutes)} min (${shiftDescription}).`,
    recommendation:
      "Ustabilizuj godzinę pobudki w zakresie +/- 30 min przez najbliższe dni, także w dni wolne.",
    relatedTags: [],
    evidence: [jetlagEvidence, midpointEvidence],
  });
};

export const evaluateSleepDebtRule = (
  targetDay: Day,
  todayTelemetry: DailyTelemetry | undefined,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): Finding | null => {
  const sleepBaseline = baselines.get("sleep_duration");

  if (!isReadyBaseline(sleepBaseline)) {
    return null;
  }

  const debtFrom = shiftDay(targetDay, -(SLEEP_DEBT_WINDOW_DAYS - 1));
  const recentDurations: Array<number> = [];

  for (const record of telemetryHistory) {
    if (record.day < debtFrom || record.day > targetDay) {
      continue;
    }

    const durationMinutes = extractCoreSignalValue(record, "sleep_duration");

    if (durationMinutes !== null) {
      recentDurations.push(durationMinutes);
    }
  }

  if (recentDurations.length < SLEEP_DEBT_MIN_RECORDED_NIGHTS) {
    return null;
  }

  let netShortfall = 0;

  for (const durationMinutes of recentDurations) {
    netShortfall += sleepBaseline.mean - durationMinutes;
  }

  const cumulativeDebtMinutes = round2(Math.max(0, netShortfall));

  if (cumulativeDebtMinutes < SLEEP_DEBT_WATCH_MINUTES) {
    return null;
  }

  const severity: Severity = cumulativeDebtMinutes >= SLEEP_DEBT_ALERT_MINUTES ? "alert" : "watch";

  const meanRecentSleep = round2(
    recentDurations.reduce((sum, item) => sum + item, 0) / recentDurations.length,
  );

  const todaySleep =
    todayTelemetry !== undefined ? extractCoreSignalValue(todayTelemetry, "sleep_duration") : null;

  const debtEvidence: EvidenceItem = {
    signal: "sleep_debt_7d",
    label: SIGNAL_METADATA.sleep_debt_7d.label,
    value: cumulativeDebtMinutes,
    baselineMean: 0,
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    delta: cumulativeDebtMinutes,
    sampleCount: recentDurations.length,
    minimumSample: SLEEP_DEBT_MIN_RECORDED_NIGHTS,
    windowDays: SLEEP_DEBT_WINDOW_DAYS,
    unit: "min",
  };

  const sleepEvidence = buildSignalEvidence(
    "sleep_duration",
    todaySleep ?? meanRecentSleep,
    sleepBaseline,
  );

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.sleepDebt,
    pillar: "well_being",
    severity,
    title: "Skumulowany dług senny (7 dni)",
    verdict: `W ostatnich 7 dniach narósł dług senny wynoszący ${formatPolishDuration(cumulativeDebtMinutes)} względem Twojej 60-dniowej normy snu.`,
    recommendation:
      "Zaplanuj dziś wcześniejsze położenie się spać o 45–60 min, żeby zacząć spłacać dług senny.",
    relatedTags: [],
    evidence: [debtEvidence, sleepEvidence],
  });
};

export const evaluateNonTrainingStressRule = (
  targetDay: Day,
  todayTelemetry: DailyTelemetry | undefined,
  activities: ReadonlyArray<Activity>,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
  todayCheckIn: CheckIn | undefined,
  yesterdayCheckIn: CheckIn | undefined,
): Finding | null => {
  if (todayTelemetry === undefined) {
    return null;
  }

  const allDayStress = extractCoreSignalValue(todayTelemetry, "all_day_stress");
  const stressBaseline = baselines.get("all_day_stress");

  if (
    !isElevatedAboveBaseline(allDayStress, stressBaseline, ALL_DAY_STRESS_MIN_ELEVATION_PTS) ||
    allDayStress === null ||
    !isReadyBaseline(stressBaseline)
  ) {
    return null;
  }

  const todayActivities = activities.filter((activity) => activity.day === targetDay);

  const activitiesLoad = todayActivities.reduce(
    (sum, activity) => sum + (activity.trainingLoad ?? 0),
    0,
  );

  const dailyTrainingLoad = extractCoreSignalValue(todayTelemetry, "training_load") ?? 0;
  const effectiveTrainingLoad = round2(Math.max(dailyTrainingLoad, activitiesLoad));

  const hasSubstantialActivity = todayActivities.some(
    (activity) =>
      (activity.trainingLoad ?? 0) > NON_TRAINING_MAX_LOAD ||
      (activity.durationSeconds ?? 0) >= SUBSTANTIAL_ACTIVITY_DURATION_SECONDS,
  );

  const stressEvidence = buildSignalEvidence("all_day_stress", allDayStress, stressBaseline);
  const trainingLoadBaseline = baselines.get("training_load");

  const trainingLoadEvidence = buildSignalEvidence(
    "training_load",
    effectiveTrainingLoad,
    trainingLoadBaseline,
  );

  const isNonTrainingDay =
    effectiveTrainingLoad <= NON_TRAINING_MAX_LOAD && !hasSubstantialActivity;

  if (isNonTrainingDay) {
    const hasWorkStressTag =
      (todayCheckIn?.tags.includes(WORK_STRESS_TAG) ?? false) ||
      (yesterdayCheckIn?.tags.includes(WORK_STRESS_TAG) ?? false);

    const relatedTags: ReadonlyArray<Tag> = hasWorkStressTag ? [WORK_STRESS_TAG] : [];
    const delta = allDayStress - stressBaseline.mean;

    const severity: Severity =
      (stressEvidence.deviation !== null && stressEvidence.deviation >= 1.5) ||
      delta >= ALL_DAY_STRESS_ALERT_DELTA_PTS
        ? "alert"
        : "watch";

    const tagSuffix = hasWorkStressTag ? " (potwierdzone tagiem „stres praca”)" : "";

    return new Finding({
      ruleId: DIAGNOSTIC_RULE_IDS.nonTrainingStress,
      pillar: "well_being",
      severity,
      title: "Podwyższony stres w dzień nietreningowy",
      verdict: `Stres całodobowy jest podwyższony w dzień bez treningu${tagSuffix}. To obciążenie pracą lub sprawami pozatreningowymi, a nie przeciążenie siłownią.`,
      recommendation:
        "Zrób dziś krótki spacer lub przerwę od bodźców i nie zmieniaj planu siłowego bez potrzeby.",
      relatedTags,
      evidence: [stressEvidence, trainingLoadEvidence],
    });
  }

  const isHighTrainingLoad = isReadyBaseline(trainingLoadBaseline)
    ? isElevatedAboveBaseline(
        effectiveTrainingLoad,
        trainingLoadBaseline,
        TRAINING_LOAD_MIN_ELEVATION,
      )
    : effectiveTrainingLoad >= HIGH_TRAINING_LOAD_FALLBACK;

  if (!isHighTrainingLoad) {
    return null;
  }

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.trainingStressLoad,
    pillar: "well_being",
    severity: "watch",
    title: "Stres powiązany z dużym obciążeniem treningowym",
    verdict:
      "Podwyższony stres całodobowy pokrywa się dziś z wysokim obciążeniem treningowym. To typowa reakcja po wysiłku, a nie izolowany stres pozatreningowy.",
    recommendation:
      "Domknij regenerację po treningu: pełnowartościowy posiłek, nawodnienie i pełna noc snu.",
    relatedTags: [],
    evidence: [stressEvidence, trainingLoadEvidence],
  });
};

const sortFindings = (findings: ReadonlyArray<Finding>): ReadonlyArray<Finding> =>
  findings.toSorted((left, right) => {
    const severityDiff = SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity];

    if (severityDiff !== 0) {
      return severityDiff;
    }

    const pillarDiff = PILLAR_RANK[right.pillar] - PILLAR_RANK[left.pillar];

    if (pillarDiff !== 0) {
      return pillarDiff;
    }

    return left.ruleId < right.ruleId ? -1 : left.ruleId > right.ruleId ? 1 : 0;
  });

const buildPillarVerdict = (
  pillar: Pillar,
  pillarFindings: ReadonlyArray<Finding>,
  hasAnyReadyBaseline: boolean,
  hasTrainingData: boolean,
  hasBodyData: boolean,
): string => {
  const lead = pillarFindings[0];

  if (lead !== undefined) {
    return lead.verdict;
  }

  switch (pillar) {
    case "health":
      return hasAnyReadyBaseline
        ? "Brak sygnałów infekcji lub stanu zapalnego. Kluczowe wskaźniki zdrowotne są w Twojej normie."
        : "Za mało danych do oceny filaru. Zbieramy Twoją 60-dniową normę (minimum 7 dni).";
    case "well_being":
      return hasAnyReadyBaseline
        ? "Regeneracja nocna, rytm snu i stres dzienny mieszczą się w Twojej 60-dniowej normie."
        : "Za mało danych do oceny filaru. Zbieramy Twoją 60-dniową normę (minimum 7 dni).";
    case "training":
      return hasAnyReadyBaseline || hasTrainingData
        ? "Regeneracja treningowa i progresja siły (e1RM) mieszczą się w normie, bez sygnałów do deloadu."
        : "Za mało danych do oceny filaru. Zbieramy 60-dniową normę regeneracji oraz historię treningów siłowych.";
    case "body_composition":
      return hasAnyReadyBaseline || hasBodyData
        ? "Trend wagi, obwód talii i aktywność NEAT nie wykazują odchyleń wymagających korekty."
        : "Za mało danych do oceny filaru. Dodaj ważenia, obwód talii oraz historię kroków (minimum 7 dni).";
  }
};

const buildDailyVerdict = (
  sortedFindings: ReadonlyArray<Finding>,
  hasAnyReadyBaseline: boolean,
  hasTodayTelemetry: boolean,
): string => {
  const lead = sortedFindings[0];

  if (lead !== undefined) {
    return lead.verdict;
  }

  if (!hasTodayTelemetry) {
    return "Brak dzisiejszych pomiarów z zegarka. Po synchronizacji policzymy pełną ocenę dnia.";
  }

  if (!hasAnyReadyBaseline) {
    return "Za mało danych do pełnej oceny. Zbieramy Twoją 60-dniową normę (wymagane minimum 7 dni pomiarów).";
  }

  return "Wszystkie kluczowe sygnały mieszczą się dziś w Twojej 60-dniowej normie, a organizm jest dobrze zregenerowany.";
};

export const evaluateDailyDiagnostics = (
  input: EvaluateDailyDiagnosticsInput,
): EvaluatedDailyDiagnostics => {
  const body = input.body ?? EMPTY_BODY_INPUT;
  const training = input.training ?? EMPTY_TRAINING_INPUT;
  const nutrition = input.nutrition ?? EMPTY_NUTRITION_INPUT;

  const baselines = computeBaselinesForDay(
    input.userId,
    input.day,
    input.telemetryHistory,
    input.computedAt,
  );

  const baselineMap = baselineMapOf(baselines);

  const todayTelemetry = input.telemetryHistory.find((record) => record.day === input.day);
  const yesterday = shiftDay(input.day, -1);
  const todayCheckIn = input.checkIns.find((entry) => entry.day === input.day);
  const yesterdayCheckIn = input.checkIns.find((entry) => entry.day === yesterday);

  const rawFindings: Array<Finding> = [];

  const healthInfection = evaluateHealthEarlyInfectionRule(todayTelemetry, baselineMap);

  if (healthInfection !== null) {
    rawFindings.push(healthInfection);
  }

  const nocturnalBlockage = evaluateNocturnalRecoveryBlockageRule(
    todayTelemetry,
    baselineMap,
    yesterdayCheckIn,
    lateMealBefore(input.day, todayTelemetry, nutrition),
  );

  if (nocturnalBlockage !== null) {
    rawFindings.push(nocturnalBlockage);
  }

  const circadianDrift = evaluateCircadianDriftRule(
    input.day,
    todayTelemetry,
    input.telemetryHistory,
    baselineMap,
  );

  if (circadianDrift !== null) {
    rawFindings.push(circadianDrift);
  }

  const sleepDebt = evaluateSleepDebtRule(
    input.day,
    todayTelemetry,
    input.telemetryHistory,
    baselineMap,
  );

  if (sleepDebt !== null) {
    rawFindings.push(sleepDebt);
  }

  const stressSeparation = evaluateNonTrainingStressRule(
    input.day,
    todayTelemetry,
    input.activities,
    baselineMap,
    todayCheckIn,
    yesterdayCheckIn,
  );

  if (stressSeparation !== null) {
    rawFindings.push(stressSeparation);
  }

  const trainingRecoveryDrop = evaluateTrainingRecoveryDropRule(
    input.userId,
    input.day,
    input.telemetryHistory,
    baselineMap,
    input.computedAt,
  );

  if (trainingRecoveryDrop !== null) {
    rawFindings.push(trainingRecoveryDrop);
  }

  const strengthPlateau = evaluateTrainingStrengthPlateauRule(input.day, training);

  if (strengthPlateau !== null) {
    rawFindings.push(strengthPlateau);
  }

  const energy =
    nutrition.foodDays.length === 0
      ? null
      : assembleEnergyBalance({
          to: input.day,
          foodDays: nutrition.foodDays,
          weightTrend: body.weightTrend,
        });

  const lateMeal = evaluateLateMealRule(
    input.day,
    todayTelemetry,
    input.telemetryHistory,
    baselineMap,
    nutrition,
  );

  if (lateMeal !== null) {
    rawFindings.push(lateMeal);
  }

  const lowProtein = evaluateLowProteinRule(input.day, nutrition);

  if (lowProtein !== null) {
    rawFindings.push(lowProtein);
  }

  const paceDrift = evaluatePaceDriftRule(input.day, nutrition, body.weightTrend, energy);

  if (paceDrift !== null) {
    rawFindings.push(paceDrift);
  }

  const bodyCompositionTrend = evaluateBodyCompositionTrendRule(
    input.day,
    body,
    training,
    caloriesAdviceOf(energy),
  );

  if (bodyCompositionTrend !== null) {
    rawFindings.push(bodyCompositionTrend);
  }

  const neatCompensation = evaluateBodyCompositionNeatCompensationRule(
    input.day,
    todayTelemetry,
    input.telemetryHistory,
    input.activities,
    training.strengthSessions,
    baselineMap,
  );

  if (neatCompensation !== null) {
    rawFindings.push(neatCompensation);
  }

  const findings = sortFindings(rawFindings);
  const overallSeverity = highestSeverityOf(findings);

  const insufficientSignals: Array<BaselineSignal> = [];

  for (const signal of BASELINE_SIGNALS) {
    const baseline = baselineMap.get(signal);

    if (baseline === undefined || baseline.status === "insufficient_data") {
      insufficientSignals.push(signal);
    }
  }

  const hasAnyReadyBaseline = baselines.some((baseline) => baseline.status === "ready");
  const hasTrainingData = training.strengthSessions.length > 0;
  const hasBodyData = body.weightTrend.length > 0 || body.circumferences.length > 0;

  const pillarStatuses: Array<PillarAssessment> = [];

  for (const pillar of EVALUATED_PILLARS) {
    const pillarFindings = findings.filter((finding) => finding.pillar === pillar);

    pillarStatuses.push({
      pillar,
      severity: highestSeverityOf(pillarFindings),
      verdict: buildPillarVerdict(
        pillar,
        pillarFindings,
        hasAnyReadyBaseline,
        hasTrainingData,
        hasBodyData,
      ),
      findingCount: pillarFindings.length,
    });
  }

  const dailyEvidence: Array<EvidenceItem> = [];

  for (const signal of DAILY_EVIDENCE_SIGNALS) {
    const value =
      todayTelemetry !== undefined ? extractCoreSignalValue(todayTelemetry, signal) : null;

    dailyEvidence.push(buildSignalEvidence(signal, value, baselineMap.get(signal)));
  }

  const verdict = buildDailyVerdict(findings, hasAnyReadyBaseline, todayTelemetry !== undefined);

  return {
    baselines,
    assessment: {
      userId: input.userId,
      day: input.day,
      overallSeverity,
      verdict,
      pillarStatuses,
      findings,
      evidence: dailyEvidence,
      insufficientSignals,
      computedAt: input.computedAt,
    },
  };
};
