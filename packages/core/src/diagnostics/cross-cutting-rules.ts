import type { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import type { Circumference } from "@body-os/domain/body/circumference";
import {
  BASELINE_WINDOW_DAYS,
  DIAGNOSTIC_RULE_IDS,
  Finding,
  MINIMUM_SAMPLE,
} from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  EvidenceItem,
  Severity,
} from "@body-os/domain/diagnostics/diagnostics";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import type {
  PeriodBodySummary,
  PeriodExerciseProgress,
  PeriodTrainingSummary,
} from "@body-os/domain/diagnostics/period-diagnosis";
import type { UserId } from "@body-os/domain/identity/user";
import type { Activity, DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { DateTime, Option } from "effect";

import { weeklyChange } from "../body/index.ts";
import { topE1rm } from "../training/index.ts";
import {
  SIGNAL_METADATA,
  computeBaselinesForDay,
  computeDeviation,
  extractCoreSignalValue,
  round2,
} from "./baseline.ts";
import type { BaselineRecord } from "./baseline.ts";
import { daysBetween, shiftDay, utcDayFromDateTime } from "./day-math.ts";
import type { DayPeriod } from "./day-math.ts";
import { estimatedExpenditureOf } from "./energy-balance.ts";
import { formatKcalPl, meanOf } from "./signal-values.ts";

export const BODY_LOOKBACK_DAYS = 90;

export const TRAINING_LOOKBACK_DAYS = 84;

const MAX_RECOVERY_STREAK_LOOKBACK_DAYS = 14;

const RECOVERY_DROP_MIN_CONSECUTIVE_DAYS = 3;

const RECOVERY_DROP_ALERT_DAYS = 5;

const HRV_MIN_DROP_MS = 4;

const RHR_MIN_ELEVATION_BPM = 3;

const NIGHT_STRESS_MIN_ELEVATION_PTS = 4;

const SKIN_TEMP_INFECTION_DELTA_CELSIUS = 0.5;

const RESPIRATION_MIN_ELEVATION_BRPM = 1;

const PLATEAU_CONSECUTIVE_SESSIONS = 3;

const PLATEAU_SESSIONS_WITHOUT_EFFORT = 4;

const PLATEAU_MAX_RIR = 1.5;

const PLATEAU_MIN_PERCEIVED_EXERTION = 7;

const PLATEAU_RECENCY_DAYS = 21;

const WEIGHT_RECENCY_DAYS = 14;

const WAIST_RECENCY_DAYS = 21;

const WAIST_MIN_COMPARISON_GAP_DAYS = 5;

const STRENGTH_RECENCY_DAYS = 28;

const TEXTBOOK_CUT_MIN_WEEKLY_CHANGE_KG = -0.6;

const TEXTBOOK_CUT_MAX_WEEKLY_CHANGE_KG = -0.3;

const EXCESS_SURPLUS_MIN_WEEKLY_GAIN_KG = 0.4;

const EXCESS_SURPLUS_ALERT_WEEKLY_GAIN_KG = 0.6;

const EXCESS_SURPLUS_ALERT_WAIST_DELTA_CM = 1.5;

const STRENGTH_MAINTAINED_TOLERANCE_PERCENT = 2.5;

const SURPLUS_CUT_KCAL = 200;

const ADVICE_STEP_KCAL = 50;

const NEAT_DROP_PERCENT_THRESHOLD = 20;

const TRAINING_LOAD_MIN_ELEVATION = 20;

const HIGH_TRAINING_LOAD_FALLBACK = 100;

export interface DiagnosticsBodyInput {
  readonly weightTrend: ReadonlyArray<WeightTrendPoint>;
  readonly circumferences: ReadonlyArray<Circumference>;
}

export interface DiagnosticsTrainingInput {
  readonly exercises: ReadonlyArray<Exercise>;
  readonly strengthSessions: ReadonlyArray<StrengthSession>;
}

export const EMPTY_BODY_INPUT: DiagnosticsBodyInput = {
  weightTrend: [],
  circumferences: [],
};

export const EMPTY_TRAINING_INPUT: DiagnosticsTrainingInput = {
  exercises: [],
  strengthSessions: [],
};

interface ExerciseSessionSummary {
  readonly day: Day;
  readonly e1rm: number;
  readonly e1rmWithoutRir: number;
  readonly averageRir: number | null;
  readonly perceivedExertion: number | null;
}

interface PlateauSession {
  readonly day: Day;
  readonly e1rm: number;
}

interface PlateauEffort {
  readonly signal: "rir" | "perceived_exertion";
  readonly values: ReadonlyArray<number>;
}

interface Plateau {
  readonly sessions: ReadonlyArray<PlateauSession>;
  readonly effort: PlateauEffort | null;
}

interface PlateauCandidate extends Plateau {
  readonly exerciseName: string;
  readonly first: PlateauSession;
  readonly last: PlateauSession;
  readonly deltaKg: number;
}

interface ExerciseStrengthWindow {
  readonly exerciseId: ExerciseId;
  readonly exerciseName: Exercise["name"];
  readonly reference: ExerciseSessionSummary;
  readonly latest: ExerciseSessionSummary;
  readonly deltaKg: number;
  readonly percentChange: number;
}

interface WeightSnapshot {
  readonly latestDay: Day;
  readonly latestTrendKg: number;
  readonly weeklyChangeKg: number | null;
  readonly sampleCount: number;
}

interface WaistSnapshot {
  readonly latestDay: Day;
  readonly latestCm: number;
  readonly previousDay: Day | null;
  readonly previousCm: number | null;
  readonly deltaCm: number | null;
  readonly sampleCount: number;
}

const formatPolishNumber = (value: number, decimals: number): string =>
  value.toFixed(decimals).replace(".", ",");

const formatSignedPolishNumber = (value: number, decimals: number): string => {
  const prefix = value > 0 ? "+" : "";

  return `${prefix}${formatPolishNumber(value, decimals)}`;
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

const isDepressedBelowBaseline = (
  value: number | null,
  baseline: BaselineRecord | undefined,
  minDrop: number,
  sdMultiplier: number = 1,
): boolean => {
  if (value === null || !isReadyBaseline(baseline)) {
    return false;
  }

  const sdComponent =
    baseline.standardDeviation !== null ? baseline.standardDeviation * sdMultiplier : 0;

  return baseline.mean - value >= Math.max(sdComponent, minDrop);
};

export const buildSignalEvidence = (
  signal: BaselineSignal,
  value: number | null,
  baseline: BaselineRecord | undefined,
  labelOverride?: string,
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
    label: labelOverride ?? meta.label,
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

const baselineMapOf = (
  baselines: ReadonlyArray<BaselineRecord>,
): ReadonlyMap<BaselineSignal, BaselineRecord> => {
  const map = new Map<BaselineSignal, BaselineRecord>();

  for (const baseline of baselines) {
    map.set(baseline.signal, baseline);
  }

  return map;
};

const isDayHealthInfection = (
  telemetry: DailyTelemetry,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): boolean => {
  const skinTemp = extractCoreSignalValue(telemetry, "skin_temperature_deviation");

  if (skinTemp === null) {
    return false;
  }

  const skinTempBaseline = baselines.get("skin_temperature_deviation");

  const effectiveTempDelta = isReadyBaseline(skinTempBaseline)
    ? round2(skinTemp - skinTempBaseline.mean)
    : round2(skinTemp);

  if (effectiveTempDelta < SKIN_TEMP_INFECTION_DELTA_CELSIUS) {
    return false;
  }

  const rhrElevated = isElevatedAboveBaseline(
    extractCoreSignalValue(telemetry, "resting_heart_rate"),
    baselines.get("resting_heart_rate"),
    RHR_MIN_ELEVATION_BPM,
  );

  const respirationElevated = isElevatedAboveBaseline(
    extractCoreSignalValue(telemetry, "respiration_rate"),
    baselines.get("respiration_rate"),
    RESPIRATION_MIN_ELEVATION_BRPM,
  );

  return rhrElevated || respirationElevated;
};

const isDayRecoveryDepressed = (
  telemetry: DailyTelemetry | undefined,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): boolean => {
  if (telemetry === undefined) {
    return false;
  }

  const hrvDepressed = isDepressedBelowBaseline(
    extractCoreSignalValue(telemetry, "hrv"),
    baselines.get("hrv"),
    HRV_MIN_DROP_MS,
  );

  if (hrvDepressed) {
    return true;
  }

  const rhrElevated = isElevatedAboveBaseline(
    extractCoreSignalValue(telemetry, "resting_heart_rate"),
    baselines.get("resting_heart_rate"),
    RHR_MIN_ELEVATION_BPM,
  );

  const nightStressElevated =
    isElevatedAboveBaseline(
      extractCoreSignalValue(telemetry, "night_stress"),
      baselines.get("night_stress"),
      NIGHT_STRESS_MIN_ELEVATION_PTS,
    ) ||
    isElevatedAboveBaseline(
      extractCoreSignalValue(telemetry, "first_half_night_stress"),
      baselines.get("first_half_night_stress"),
      NIGHT_STRESS_MIN_ELEVATION_PTS,
    );

  if (rhrElevated && nightStressElevated) {
    return true;
  }

  return isDayHealthInfection(telemetry, baselines);
};

export const evaluateTrainingRecoveryDropRule = (
  userId: UserId,
  targetDay: Day,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  todayBaselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
  computedAt: DateTime.Utc,
): Finding | null => {
  const telemetryByDay = new Map(telemetryHistory.map((record) => [record.day, record]));
  const todayTelemetry = telemetryByDay.get(targetDay);

  if (!isDayRecoveryDepressed(todayTelemetry, todayBaselines) || todayTelemetry === undefined) {
    return null;
  }

  let streak = 1;
  let streakStartDay = targetDay;

  for (let offset = 1; offset < MAX_RECOVERY_STREAK_LOOKBACK_DAYS; offset += 1) {
    const checkDay = shiftDay(targetDay, -offset);
    const checkTelemetry = telemetryByDay.get(checkDay);

    if (checkTelemetry === undefined) {
      break;
    }

    const checkBaselines = baselineMapOf(
      computeBaselinesForDay(userId, checkDay, telemetryHistory, computedAt),
    );

    if (!isDayRecoveryDepressed(checkTelemetry, checkBaselines)) {
      break;
    }

    streak += 1;
    streakStartDay = checkDay;
  }

  if (streak < RECOVERY_DROP_MIN_CONSECUTIVE_DAYS) {
    return null;
  }

  const todayHrv = extractCoreSignalValue(todayTelemetry, "hrv");
  const hrvBaseline = todayBaselines.get("hrv");
  const hrvEvidence = buildSignalEvidence("hrv", todayHrv, hrvBaseline);

  const todayRhr = extractCoreSignalValue(todayTelemetry, "resting_heart_rate");
  const rhrBaseline = todayBaselines.get("resting_heart_rate");
  const rhrEvidence = buildSignalEvidence("resting_heart_rate", todayRhr, rhrBaseline);

  const todayNightStress = extractCoreSignalValue(todayTelemetry, "night_stress");
  const nightStressBaseline = todayBaselines.get("night_stress");

  const nightStressEvidence = buildSignalEvidence(
    "night_stress",
    todayNightStress,
    nightStressBaseline,
  );

  const streakEvidence: EvidenceItem = {
    signal: "recovery_drop_streak",
    label: SIGNAL_METADATA.recovery_drop_streak.label,
    value: streak,
    baselineMean: 0,
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    delta: streak,
    sampleCount: streak,
    minimumSample: RECOVERY_DROP_MIN_CONSECUTIVE_DAYS,
    windowDays: MAX_RECOVERY_STREAK_LOOKBACK_DAYS,
    unit: "days",
  };

  const evidence: Array<EvidenceItem> = [streakEvidence];

  if (todayHrv !== null || hrvBaseline !== undefined) {
    evidence.push(hrvEvidence);
  }

  if (todayRhr !== null || rhrBaseline !== undefined) {
    evidence.push(rhrEvidence);
  }

  if (todayNightStress !== null || nightStressBaseline !== undefined) {
    evidence.push(nightStressEvidence);
  }

  const hasSevereDeviation =
    (hrvEvidence.deviation !== null && hrvEvidence.deviation <= -2) ||
    (rhrEvidence.deviation !== null && rhrEvidence.deviation >= 2) ||
    (nightStressEvidence.deviation !== null && nightStressEvidence.deviation >= 2) ||
    isDayHealthInfection(todayTelemetry, todayBaselines);

  const severity: Severity =
    streak >= RECOVERY_DROP_ALERT_DAYS || hasSevereDeviation ? "alert" : "watch";

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.trainingSustainedRecoveryDrop,
    pillar: "training",
    severity,
    title: "Spadek regeneracji przez kilka dni z rzędu",
    verdict: `Regeneracja jest obniżona już ${streak} dni z rzędu (${streakStartDay} – ${targetDay}) względem Twojej 60-dniowej normy. Nie dokładaj pełnej objętości treningowej.`,
    recommendation: "Utrzymaj ciężar, zrób o 25 do 30% mniej serii roboczych.",
    relatedTags: [],
    evidence,
  });
};

const chronologicallySessions = (left: StrengthSession, right: StrengthSession): number =>
  left.day === right.day
    ? DateTime.toEpochMillis(left.loggedAt) - DateTime.toEpochMillis(right.loggedAt)
    : left.day.localeCompare(right.day);

const workingSetsOf = (sets: ReadonlyArray<LoggedSet>): ReadonlyArray<LoggedSet> =>
  sets.filter((set) => set.kind === "working");

const groupExerciseSessions = (
  sessions: ReadonlyArray<StrengthSession>,
  fromDay: Day,
  toDay: Day,
): ReadonlyMap<ExerciseId, ReadonlyArray<ExerciseSessionSummary>> => {
  const grouped = new Map<ExerciseId, Array<ExerciseSessionSummary>>();

  const relevant = sessions
    .filter((session) => session.day >= fromDay && session.day <= toDay)
    .toSorted(chronologicallySessions);

  for (const session of relevant) {
    const setsByExercise = new Map<ExerciseId, Array<LoggedSet>>();

    for (const exerciseEntry of session.exercises) {
      const working = workingSetsOf(exerciseEntry.sets);

      if (working.length === 0) {
        continue;
      }

      const existing = setsByExercise.get(exerciseEntry.exerciseId) ?? [];
      existing.push(...working);
      setsByExercise.set(exerciseEntry.exerciseId, existing);
    }

    for (const [exerciseId, workingSets] of setsByExercise) {
      const e1rm = topE1rm(workingSets);
      const e1rmWithoutRir = topE1rm(workingSets.map((set) => ({ ...set, rir: null })));

      if (e1rm === null || e1rmWithoutRir === null) {
        continue;
      }

      const rirValues = workingSets.flatMap((set) => (set.rir === null ? [] : [set.rir]));
      const meanRir = meanOf(rirValues);

      const history = grouped.get(exerciseId) ?? [];

      history.push({
        day: session.day,
        e1rm,
        e1rmWithoutRir,
        averageRir: meanRir === null ? null : round2(meanRir),
        perceivedExertion: session.perceivedExertion,
      });

      grouped.set(exerciseId, history);
    }
  }

  return grouped;
};

const EFFORT_THRESHOLDS = {
  rir: { limit: PLATEAU_MAX_RIR, label: "RIR", mean: "średni RIR", unit: "rir" },
  perceived_exertion: {
    limit: PLATEAU_MIN_PERCEIVED_EXERTION,
    label: "RPE treningu",
    mean: "średnie RPE",
    unit: "rpe",
  },
} as const;

const loggedForAll = (values: ReadonlyArray<number | null>): ReadonlyArray<number> | undefined => {
  const logged = values.flatMap((value) => (value === null ? [] : [value]));

  return logged.length === values.length ? logged : undefined;
};

const ignoringRir = (sessions: ReadonlyArray<ExerciseSessionSummary>) =>
  sessions.map(({ day, e1rmWithoutRir }) => ({ day, e1rm: e1rmWithoutRir }));

const hardSessionsOf = (history: ReadonlyArray<ExerciseSessionSummary>): Plateau | null => {
  const recent = history.slice(-PLATEAU_CONSECUTIVE_SESSIONS);

  if (recent.length < PLATEAU_CONSECUTIVE_SESSIONS) {
    return null;
  }

  const rir = loggedForAll(recent.map((session) => session.averageRir));

  if (rir !== undefined) {
    return rir.every((value) => value <= PLATEAU_MAX_RIR)
      ? { sessions: recent, effort: { signal: "rir", values: rir } }
      : null;
  }

  const exertion = loggedForAll(recent.map((session) => session.perceivedExertion));

  if (exertion !== undefined) {
    return exertion.every((value) => value >= PLATEAU_MIN_PERCEIVED_EXERTION)
      ? {
          sessions: ignoringRir(recent),
          effort: { signal: "perceived_exertion", values: exertion },
        }
      : null;
  }

  const longer = history.slice(-PLATEAU_SESSIONS_WITHOUT_EFFORT);

  return longer.length < PLATEAU_SESSIONS_WITHOUT_EFFORT
    ? null
    : { sessions: ignoringRir(longer), effort: null };
};

const plateauVerdict = (
  lead: PlateauCandidate,
  candidates: ReadonlyArray<PlateauCandidate>,
): string => {
  if (candidates.length > 1) {
    const names = candidates.map((candidate) => candidate.exerciseName).join(", ");

    return candidates.every((candidate) => candidate.effort?.signal === "rir")
      ? `Brak progresu e1RM przez 3 kolejne treningi przy wysokim wysiłku (RIR ≤ 1,5) w ćwiczeniach: ${names}.`
      : `Brak progresu e1RM przez co najmniej 3 kolejne treningi w ćwiczeniach: ${names}.`;
  }

  const results = lead.sessions
    .map((session) => `${session.day}: ${formatPolishNumber(session.e1rm, 1)} kg`)
    .join(", ");

  const stalled = `Brak progresu e1RM w ćwiczeniu ${lead.exerciseName} przez ${lead.sessions.length} kolejne treningi (${results})`;
  const meanEffort = lead.effort === null ? null : meanOf(lead.effort.values);

  return lead.effort === null || meanEffort === null
    ? `${stalled}.`
    : `${stalled} przy wysokim wysiłku (${EFFORT_THRESHOLDS[lead.effort.signal].mean} ${formatPolishNumber(round2(meanEffort), 1)}).`;
};

const plateauEvidence = ({
  exerciseName,
  sessions,
  effort,
  first,
  last,
}: PlateauCandidate): ReadonlyArray<EvidenceItem> => {
  const shared = {
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    sampleCount: sessions.length,
    minimumSample: sessions.length,
    windowDays: Math.max(1, daysBetween(first.day, last.day) + 1),
  };

  return sessions.flatMap((session, index): ReadonlyArray<EvidenceItem> => {
    const strength: EvidenceItem = {
      ...shared,
      signal: "e1rm",
      label: `${exerciseName}: e1RM (${session.day})`,
      value: session.e1rm,
      baselineMean: first.e1rm,
      delta: round2(session.e1rm - first.e1rm),
      unit: "kg",
    };

    const value = effort?.values[index];

    if (effort === null || value === undefined) {
      return [strength];
    }

    const { label, limit, unit } = EFFORT_THRESHOLDS[effort.signal];

    return [
      strength,
      {
        ...shared,
        signal: effort.signal,
        label: `${exerciseName}: ${label} (${session.day})`,
        value,
        baselineMean: limit,
        delta: round2(value - limit),
        unit,
      },
    ];
  });
};

export const evaluateTrainingStrengthPlateauRule = (
  targetDay: Day,
  training: DiagnosticsTrainingInput,
): Finding | null => {
  if (training.strengthSessions.length === 0) {
    return null;
  }

  const catalog = new Map(training.exercises.map((exercise) => [exercise.id, exercise]));
  const lookbackFrom = shiftDay(targetDay, -TRAINING_LOOKBACK_DAYS);
  const grouped = groupExerciseSessions(training.strengthSessions, lookbackFrom, targetDay);
  const candidates: Array<PlateauCandidate> = [];

  for (const [exerciseId, history] of grouped) {
    const exercise = catalog.get(exerciseId);
    const plateau = hardSessionsOf(history);
    const first = plateau?.sessions[0];
    const last = plateau?.sessions.at(-1);

    if (
      exercise === undefined ||
      plateau === null ||
      first === undefined ||
      last === undefined ||
      daysBetween(last.day, targetDay) > PLATEAU_RECENCY_DAYS ||
      plateau.sessions.some((session) => session.e1rm > first.e1rm)
    ) {
      continue;
    }

    candidates.push({
      ...plateau,
      exerciseName: exercise.name,
      first,
      last,
      deltaKg: round2(last.e1rm - first.e1rm),
    });
  }

  candidates.sort(
    (left, right) =>
      left.deltaKg - right.deltaKg || left.exerciseName.localeCompare(right.exerciseName, "pl"),
  );

  const lead = candidates[0];

  if (lead === undefined) {
    return null;
  }

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.trainingStrengthPlateau,
    pillar: "training",
    severity: "watch",
    title: "Brak progresu siły (sygnał na deload)",
    verdict: plateauVerdict(lead, candidates),
    recommendation:
      "Zaplanuj tydzień deloadu albo zmniejsz liczbę serii roboczych o 20–30%, żeby odblokować progres siły.",
    relatedTags: [],
    evidence: candidates.flatMap(plateauEvidence),
  });
};

const computeWeightSnapshot = (
  weightTrend: ReadonlyArray<WeightTrendPoint>,
  targetDay: Day,
): WeightSnapshot | null => {
  const upToDay = weightTrend
    .filter((point) => utcDayFromDateTime(point.weighIn.takenAt) <= targetDay)
    .toSorted(
      (left, right) =>
        DateTime.toEpochMillis(left.weighIn.takenAt) -
        DateTime.toEpochMillis(right.weighIn.takenAt),
    );

  const latest = upToDay.at(-1);

  if (latest === undefined) {
    return null;
  }

  const latestDay = utcDayFromDateTime(latest.weighIn.takenAt);
  const change = weeklyChange(upToDay);

  return {
    latestDay,
    latestTrendKg: round2(latest.trendKg),
    weeklyChangeKg: Option.isSome(change) ? round2(change.value) : null,
    sampleCount: upToDay.length,
  };
};

const computeWaistSnapshot = (
  circumferences: ReadonlyArray<Circumference>,
  targetDay: Day,
): WaistSnapshot | null => {
  const waistPoints = circumferences
    .filter((entry) => entry.site === "waist" && entry.day <= targetDay)
    .toSorted((left, right) => left.day.localeCompare(right.day));

  const latest = waistPoints.at(-1);

  if (latest === undefined) {
    return null;
  }

  const earlier = waistPoints.slice(0, -1);

  const previous =
    earlier.findLast(
      (entry) => daysBetween(entry.day, latest.day) >= WAIST_MIN_COMPARISON_GAP_DAYS,
    ) ?? earlier.at(-1);

  return {
    latestDay: latest.day,
    latestCm: round2(latest.centimetres),
    previousDay: previous?.day ?? null,
    previousCm: previous === undefined ? null : round2(previous.centimetres),
    deltaCm: previous === undefined ? null : round2(latest.centimetres - previous.centimetres),
    sampleCount: waistPoints.length,
  };
};

const evaluateRecentStrengthWindows = (
  targetDay: Day,
  training: DiagnosticsTrainingInput,
): ReadonlyArray<ExerciseStrengthWindow> => {
  if (training.strengthSessions.length === 0) {
    return [];
  }

  const catalog = new Map(training.exercises.map((exercise) => [exercise.id, exercise]));
  const lookbackFrom = shiftDay(targetDay, -TRAINING_LOOKBACK_DAYS);
  const grouped = groupExerciseSessions(training.strengthSessions, lookbackFrom, targetDay);
  const windows: Array<ExerciseStrengthWindow> = [];

  for (const [exerciseId, sessions] of grouped) {
    if (sessions.length < 2) {
      continue;
    }

    const exercise = catalog.get(exerciseId);

    if (exercise === undefined) {
      continue;
    }

    const recent = sessions.slice(-PLATEAU_CONSECUTIVE_SESSIONS);
    const reference = recent[0];
    const latest = recent.at(-1);

    if (reference === undefined || latest === undefined) {
      continue;
    }

    if (daysBetween(latest.day, targetDay) > STRENGTH_RECENCY_DAYS) {
      continue;
    }

    const deltaKg = round2(latest.e1rm - reference.e1rm);

    const percentChange =
      reference.e1rm === 0 ? 0 : round2(((latest.e1rm - reference.e1rm) / reference.e1rm) * 100);

    windows.push({
      exerciseId,
      exerciseName: exercise.name,
      reference,
      latest,
      deltaKg,
      percentChange,
    });
  }

  return windows.toSorted((left, right) =>
    left.exerciseName.localeCompare(right.exerciseName, "pl"),
  );
};

const buildBodyCompositionEvidence = (
  weight: WeightSnapshot & { readonly weeklyChangeKg: number },
  waist: WaistSnapshot & {
    readonly previousDay: Day;
    readonly previousCm: number;
    readonly deltaCm: number;
  },
  strengthWindows: ReadonlyArray<ExerciseStrengthWindow>,
): ReadonlyArray<EvidenceItem> => {
  const items: Array<EvidenceItem> = [
    {
      signal: "weight_weekly_change",
      label: `Zmiana tygodniowa trendu wagi (${weight.latestDay})`,
      value: weight.weeklyChangeKg,
      baselineMean: null,
      baselineStandardDeviation: null,
      ewma: weight.latestTrendKg,
      deviation: null,
      delta: weight.weeklyChangeKg,
      sampleCount: weight.sampleCount,
      minimumSample: 2,
      windowDays: 7,
      unit: "kg/week",
    },
    {
      signal: "waist_circumference",
      label: `Obwód talii (${waist.previousDay} → ${waist.latestDay})`,
      value: waist.latestCm,
      baselineMean: waist.previousCm,
      baselineStandardDeviation: null,
      ewma: null,
      deviation: null,
      delta: waist.deltaCm,
      sampleCount: waist.sampleCount,
      minimumSample: 2,
      windowDays: Math.max(1, daysBetween(waist.previousDay, waist.latestDay)),
      unit: "cm",
    },
  ];

  for (const strength of strengthWindows) {
    items.push({
      signal: "e1rm",
      label: `${strength.exerciseName}: e1RM (${strength.reference.day} → ${strength.latest.day})`,
      value: strength.latest.e1rm,
      baselineMean: strength.reference.e1rm,
      baselineStandardDeviation: null,
      ewma: null,
      deviation: null,
      delta: strength.deltaKg,
      sampleCount: 2,
      minimumSample: 2,
      windowDays: Math.max(1, daysBetween(strength.reference.day, strength.latest.day)),
      unit: "kg",
    });
  }

  return items;
};

export interface CaloriesAdvice {
  readonly averageIntake: number;
  readonly expenditure: number;
}

export const caloriesAdviceOf = (energy: EnergyBalance | null): CaloriesAdvice | null => {
  const estimated = estimatedExpenditureOf(energy);

  return estimated === null || energy === null || energy.averageIntake === null
    ? null
    : { averageIntake: energy.averageIntake, expenditure: estimated.calories };
};

const toAdviceStep = (calories: number) =>
  Math.round(calories / ADVICE_STEP_KCAL) * ADVICE_STEP_KCAL;

const textbookCutRecommendation = (advice: CaloriesAdvice | null): string =>
  advice === null
    ? "Utrzymaj obecny deficyt kaloryczny i objętość treningową, bo obecne tempo chroni siłę."
    : `Zostań przy około ${formatKcalPl(toAdviceStep(advice.averageIntake))} dziennie (Twój wydatek to około ${formatKcalPl(advice.expenditure)}) i przy obecnej objętości treningowej, bo to tempo chroni siłę.`;

const excessSurplusRecommendation = (advice: CaloriesAdvice | null): string =>
  advice === null
    ? "Zetnij lekko kalorie (o 150–250 kcal dziennie) albo popraw sen i regenerację, zanim zwiększysz objętość."
    : `Zetnij do ${formatKcalPl(toAdviceStep(advice.averageIntake - SURPLUS_CUT_KCAL))} dziennie (teraz średnio ${formatKcalPl(advice.averageIntake)} przy wydatku około ${formatKcalPl(advice.expenditure)}) albo popraw sen i regenerację, zanim zwiększysz objętość.`;

export const evaluateBodyCompositionTrendRule = (
  targetDay: Day,
  body: DiagnosticsBodyInput,
  training: DiagnosticsTrainingInput,
  advice: CaloriesAdvice | null = null,
): Finding | null => {
  const weight = computeWeightSnapshot(body.weightTrend, targetDay);

  if (
    weight === null ||
    weight.weeklyChangeKg === null ||
    daysBetween(weight.latestDay, targetDay) > WEIGHT_RECENCY_DAYS
  ) {
    return null;
  }

  const waist = computeWaistSnapshot(body.circumferences, targetDay);

  if (
    waist === null ||
    waist.previousDay === null ||
    waist.previousCm === null ||
    waist.deltaCm === null ||
    daysBetween(waist.latestDay, targetDay) > WAIST_RECENCY_DAYS
  ) {
    return null;
  }

  const strengthWindows = evaluateRecentStrengthWindows(targetDay, training);

  if (strengthWindows.length === 0) {
    return null;
  }

  const averagePercentChange = meanOf(strengthWindows.map((item) => item.percentChange));

  if (averagePercentChange === null) {
    return null;
  }

  const maintainedCount = strengthWindows.filter(
    (item) => item.percentChange >= -STRENGTH_MAINTAINED_TOLERANCE_PERCENT,
  ).length;

  const stalledCount = strengthWindows.filter(
    (item) => item.latest.e1rm <= item.reference.e1rm,
  ).length;

  const strengthMaintained =
    maintainedCount >= strengthWindows.length / 2 &&
    averagePercentChange >= -STRENGTH_MAINTAINED_TOLERANCE_PERCENT;

  const strengthStalled = stalledCount > strengthWindows.length / 2 && averagePercentChange <= 0;

  const readyWeight = { ...weight, weeklyChangeKg: weight.weeklyChangeKg };

  const readyWaist = {
    ...waist,
    previousDay: waist.previousDay,
    previousCm: waist.previousCm,
    deltaCm: waist.deltaCm,
  };

  if (
    readyWeight.weeklyChangeKg >= TEXTBOOK_CUT_MIN_WEEKLY_CHANGE_KG &&
    readyWeight.weeklyChangeKg <= TEXTBOOK_CUT_MAX_WEEKLY_CHANGE_KG &&
    readyWaist.deltaCm <= 0 &&
    strengthMaintained
  ) {
    const waistPhrase =
      readyWaist.deltaCm < 0
        ? `talia spadła o ${formatPolishNumber(Math.abs(readyWaist.deltaCm), 1)} cm`
        : "talia pozostaje stabilna";

    return new Finding({
      ruleId: DIAGNOSTIC_RULE_IDS.bodyCompositionTextbookCut,
      pillar: "body_composition",
      severity: "ok",
      title: "Redukcja idzie książkowo",
      verdict: `Redukcja idzie książkowo: trend wagi spada o ${formatPolishNumber(Math.abs(readyWeight.weeklyChangeKg), 2)} kg/tyg, ${waistPhrase}, a siła (e1RM) jest utrzymana.`,
      recommendation: textbookCutRecommendation(advice),
      relatedTags: [],
      evidence: buildBodyCompositionEvidence(readyWeight, readyWaist, strengthWindows),
    });
  }

  if (
    readyWeight.weeklyChangeKg >= EXCESS_SURPLUS_MIN_WEEKLY_GAIN_KG &&
    readyWaist.deltaCm > 0 &&
    strengthStalled
  ) {
    const severity: Severity =
      readyWeight.weeklyChangeKg >= EXCESS_SURPLUS_ALERT_WEEKLY_GAIN_KG ||
      readyWaist.deltaCm >= EXCESS_SURPLUS_ALERT_WAIST_DELTA_CM
        ? "alert"
        : "watch";

    return new Finding({
      ruleId: DIAGNOSTIC_RULE_IDS.bodyCompositionExcessSurplus,
      pillar: "body_composition",
      severity,
      title: "Nadwyżka idzie głównie w tłuszcz",
      verdict: `Nadwyżka idzie głównie w tłuszcz: trend wagi rośnie o ${formatSignedPolishNumber(readyWeight.weeklyChangeKg, 2)} kg/tyg, talia wzrosła o ${formatSignedPolishNumber(readyWaist.deltaCm, 1)} cm, a siła (e1RM) stoi w miejscu.`,
      recommendation: excessSurplusRecommendation(advice),
      relatedTags: [],
      evidence: buildBodyCompositionEvidence(readyWeight, readyWaist, strengthWindows),
    });
  }

  return null;
};

export const evaluateBodyCompositionNeatCompensationRule = (
  targetDay: Day,
  todayTelemetry: DailyTelemetry | undefined,
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  activities: ReadonlyArray<Activity>,
  strengthSessions: ReadonlyArray<StrengthSession>,
  baselines: ReadonlyMap<BaselineSignal, BaselineRecord>,
): Finding | null => {
  if (todayTelemetry === undefined) {
    return null;
  }

  const todaySteps = extractCoreSignalValue(todayTelemetry, "steps");
  const stepsBaseline = baselines.get("steps");

  if (todaySteps === null || !isReadyBaseline(stepsBaseline) || stepsBaseline.mean <= 0) {
    return null;
  }

  const yesterday = shiftDay(targetDay, -1);

  const hasStrengthSessionYesterday = strengthSessions.some(
    (session) =>
      session.day === yesterday &&
      session.exercises.some((exercise) => workingSetsOf(exercise.sets).length > 0),
  );

  const yesterdayTelemetry = telemetryHistory.find((record) => record.day === yesterday);
  const yesterdayActivities = activities.filter((activity) => activity.day === yesterday);

  const yesterdayActivityLoad = yesterdayActivities.reduce(
    (sum, activity) => sum + (activity.trainingLoad ?? 0),
    0,
  );

  const yesterdayDailyLoad =
    yesterdayTelemetry !== undefined
      ? (extractCoreSignalValue(yesterdayTelemetry, "training_load") ?? 0)
      : 0;

  const yesterdayLoad = round2(Math.max(yesterdayDailyLoad, yesterdayActivityLoad));
  const trainingLoadBaseline = baselines.get("training_load");

  const isHighTrainingLoadYesterday =
    yesterdayLoad > 0 &&
    (isReadyBaseline(trainingLoadBaseline)
      ? isElevatedAboveBaseline(yesterdayLoad, trainingLoadBaseline, TRAINING_LOAD_MIN_ELEVATION) ||
        yesterdayLoad >= HIGH_TRAINING_LOAD_FALLBACK
      : yesterdayLoad >= HIGH_TRAINING_LOAD_FALLBACK);

  if (!hasStrengthSessionYesterday && !isHighTrainingLoadYesterday) {
    return null;
  }

  const dropPercent = round2(((stepsBaseline.mean - todaySteps) / stepsBaseline.mean) * 100);

  if (dropPercent <= NEAT_DROP_PERCENT_THRESHOLD) {
    return null;
  }

  const stepsEvidence = buildSignalEvidence("steps", todaySteps, stepsBaseline);

  const dropEvidence: EvidenceItem = {
    signal: "neat_drop_percent",
    label: `Spadek kroków (NEAT) po treningu (${yesterday})`,
    value: dropPercent,
    baselineMean: 0,
    baselineStandardDeviation: null,
    ewma: null,
    deviation: null,
    delta: round2(-dropPercent),
    sampleCount: stepsBaseline.sampleCount,
    minimumSample: stepsBaseline.minimumSample,
    windowDays: stepsBaseline.windowDays,
    unit: "%",
  };

  const evidence: Array<EvidenceItem> = [stepsEvidence, dropEvidence];

  if (yesterdayLoad > 0) {
    evidence.push(
      buildSignalEvidence(
        "training_load",
        yesterdayLoad,
        trainingLoadBaseline,
        `Obciążenie treningowe (${yesterday})`,
      ),
    );
  }

  return new Finding({
    ruleId: DIAGNOSTIC_RULE_IDS.bodyCompositionNeatCompensation,
    pillar: "body_composition",
    severity: "watch",
    title: "Nieświadoma kompensacja NEAT po treningu",
    verdict: `Po ciężkim treningu (${yesterday}) dzienna liczba kroków spadła o ${formatPolishNumber(dropPercent, 1)}% poniżej Twojej 60-dniowej normy (${Math.round(todaySteps)} wobec ${Math.round(stepsBaseline.mean)} kroków). To sygnał nieświadomej kompensacji NEAT.`,
    recommendation:
      "Zaplanuj dzień po ciężkim treningu spokojny, 15–20-minutowy spacer, żeby utrzymać dzienny wydatek NEAT.",
    relatedTags: [],
    evidence,
  });
};

export const summarizePeriodBody = (
  body: DiagnosticsBodyInput,
  period: DayPeriod,
): PeriodBodySummary => {
  const weighInCount = body.weightTrend.filter((point) => {
    const day = utcDayFromDateTime(point.weighIn.takenAt);

    return day >= period.from && day <= period.to;
  }).length;

  const waistMeasurementCount = body.circumferences.filter(
    (entry) => entry.site === "waist" && entry.day >= period.from && entry.day <= period.to,
  ).length;

  const weight = computeWeightSnapshot(body.weightTrend, period.to);
  const waist = computeWaistSnapshot(body.circumferences, period.to);

  return {
    weighInCount,
    latestWeightTrendKg: weight?.latestTrendKg ?? null,
    weeklyChangeKg: weight?.weeklyChangeKg ?? null,
    waistMeasurementCount,
    latestWaistCm: waist?.latestCm ?? null,
    waistDeltaCm: waist?.deltaCm ?? null,
  };
};

export const summarizePeriodTraining = (
  training: DiagnosticsTrainingInput,
  period: DayPeriod,
): PeriodTrainingSummary => {
  const periodSessions = training.strengthSessions
    .filter((session) => session.day >= period.from && session.day <= period.to)
    .toSorted(chronologicallySessions);

  let workingSetCount = 0;

  for (const session of periodSessions) {
    for (const exerciseEntry of session.exercises) {
      workingSetCount += workingSetsOf(exerciseEntry.sets).length;
    }
  }

  const catalog = new Map(training.exercises.map((exercise) => [exercise.id, exercise]));
  const periodGrouped = groupExerciseSessions(training.strengthSessions, period.from, period.to);

  const lookbackGrouped = groupExerciseSessions(
    training.strengthSessions,
    shiftDay(period.from, -TRAINING_LOOKBACK_DAYS),
    period.to,
  );

  const exercises: Array<PeriodExerciseProgress> = [];

  for (const [exerciseId, sessionsInPeriod] of periodGrouped) {
    const exercise = catalog.get(exerciseId);

    if (exercise === undefined) {
      continue;
    }

    const latest = sessionsInPeriod.at(-1);
    const earliestInPeriod = sessionsInPeriod[0];

    const allSessions = lookbackGrouped.get(exerciseId) ?? sessionsInPeriod;
    const priorBeforePeriod = allSessions.findLast((session) => session.day < period.from);

    const reference =
      sessionsInPeriod.length >= 2 ? earliestInPeriod : (priorBeforePeriod ?? undefined);

    const e1rmDelta =
      latest !== undefined && reference !== undefined ? round2(latest.e1rm - reference.e1rm) : null;

    const rirValues = sessionsInPeriod.flatMap((session) =>
      session.averageRir === null ? [] : [session.averageRir],
    );

    const averageRir = meanOf(rirValues);

    exercises.push({
      exerciseId,
      exerciseName: exercise.name,
      sessionCount: sessionsInPeriod.length,
      latestE1rm: latest?.e1rm ?? null,
      e1rmDelta,
      averageRir: averageRir === null ? null : round2(averageRir),
    });
  }

  exercises.sort((left, right) => left.exerciseName.localeCompare(right.exerciseName, "pl"));

  return {
    strengthSessionCount: periodSessions.length,
    workingSetCount,
    exercises,
  };
};
