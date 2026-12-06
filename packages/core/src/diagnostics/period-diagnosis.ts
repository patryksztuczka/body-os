import type { CheckIn, Tag } from "@body-os/domain/context/check-in";
import type { DayStatus } from "@body-os/domain/diagnostics/daily-cockpit";
import { BASELINE_WINDOW_DAYS, MINIMUM_SAMPLE } from "@body-os/domain/diagnostics/diagnostics";
import type {
  BaselineSignal,
  Finding,
  Pillar,
  PillarAssessment,
  Severity,
} from "@body-os/domain/diagnostics/diagnostics";
import { PeriodDiagnosis } from "@body-os/domain/diagnostics/period-diagnosis";
import type {
  PeriodContext,
  PeriodFinding,
  PeriodTagCorrelations,
  SignalTrend,
  TagCount,
} from "@body-os/domain/diagnostics/period-diagnosis";
import type { UserId } from "@body-os/domain/identity/user";
import type { Activity, DailyTelemetry, Day } from "@body-os/domain/telemetry/telemetry";
import type { DateTime } from "effect";

import {
  SIGNAL_METADATA,
  computeBaselineStats,
  computeDeviation,
  computeEwma,
  extractCoreSignalValue,
  round2,
} from "./baseline.ts";
import type { TimedValue } from "./baseline.ts";
import {
  EMPTY_BODY_INPUT,
  EMPTY_TRAINING_INPUT,
  summarizePeriodBody,
  summarizePeriodTraining,
} from "./cross-cutting-rules.ts";
import type { DiagnosticsBodyInput, DiagnosticsTrainingInput } from "./cross-cutting-rules.ts";
import { directionOf, evaluateDay, pillarsNotAssessedOf } from "./daily-cockpit.ts";
import type { ExperimentWithAdherence } from "./daily-cockpit.ts";
import { enumeratePeriod, shiftDay } from "./day-math.ts";
import type { DayPeriod } from "./day-math.ts";
import { computeExperimentReport } from "./experiment-report.ts";
import type { DiagnosticsNutritionInput } from "./nutrition-rules.ts";
import { formatChangePl, formatValuePl, meanOf } from "./signal-values.ts";
import { computeTagCorrelations } from "./tag-correlations.ts";

const TREND_SIGNALS: ReadonlyArray<BaselineSignal> = [
  "hrv",
  "resting_heart_rate",
  "night_stress",
  "all_day_stress",
  "sleep_duration",
  "sleep_midpoint",
  "skin_temperature_deviation",
  "respiration_rate",
  "steps",
  "training_load",
];

const PERIOD_DEVIATION_THRESHOLD = 0.5;

const TOP_TAGS = 5;

const SEVERITY_RANK: Readonly<Record<Severity, number>> = { ok: 0, watch: 1, alert: 2 };

const DIRECTION_PL = {
  higher: "powyżej normy",
  lower: "poniżej normy",
  typical: "w normie",
} as const;

export interface PeriodDiagnosisInput {
  readonly userId: UserId;
  readonly period: DayPeriod;
  readonly today: Day;
  readonly telemetryHistory: ReadonlyArray<DailyTelemetry>;
  readonly activities: ReadonlyArray<Activity>;
  readonly checkIns: ReadonlyArray<CheckIn>;
  readonly body?: DiagnosticsBodyInput | undefined;
  readonly training?: DiagnosticsTrainingInput | undefined;
  readonly nutrition?: DiagnosticsNutritionInput | undefined;
  readonly experiments: ReadonlyArray<ExperimentWithAdherence>;
  readonly computedAt: DateTime.Utc;
}

export const periodDiagnosisTelemetryRange = (
  period: DayPeriod,
  experiments: ReadonlyArray<ExperimentWithAdherence>,
): DayPeriod => {
  const firstDay = experiments.reduce(
    (first, { experiment }) => (experiment.startDay < first ? experiment.startDay : first),
    period.from,
  );

  const lastDay = experiments.reduce(
    (last, { experiment }) => (experiment.endDay > last ? experiment.endDay : last),
    period.to,
  );

  return { from: shiftDay(firstDay, -BASELINE_WINDOW_DAYS), to: shiftDay(lastDay, 1) };
};

export const experimentOverlapsPeriod = (
  experiment: ExperimentWithAdherence["experiment"],
  period: DayPeriod,
): boolean => experiment.startDay <= period.to && experiment.endDay >= period.from;

export const countDaysPl = (count: number): string => `${count} ${count === 1 ? "dzień" : "dni"}`;

const maxSeverity = (severities: ReadonlyArray<Severity>): Severity =>
  severities.reduce<Severity>(
    (highest, severity) => (SEVERITY_RANK[severity] > SEVERITY_RANK[highest] ? severity : highest),
    "ok",
  );

const pointsOf = (
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  signal: BaselineSignal,
  period: DayPeriod,
): ReadonlyArray<TimedValue> =>
  telemetryHistory
    .filter((record) => record.day >= period.from && record.day <= period.to)
    .toSorted((left, right) => (left.day < right.day ? -1 : left.day > right.day ? 1 : 0))
    .flatMap((record) => {
      const value = extractCoreSignalValue(record, signal);

      return value === null || !Number.isFinite(value) ? [] : [{ day: record.day, value }];
    });

const trendSummary = (trend: Omit<SignalTrend, "summary">): string => {
  if (trend.periodMean === null) {
    return `${trend.label}: brak pomiarów w tym okresie.`;
  }

  const mean = `${trend.label}: średnio ${formatValuePl(trend.periodMean, trend.unit)} w okresie (dni: ${trend.sampleCount})`;

  if (
    trend.direction === "insufficient_data" ||
    trend.baselineMean === null ||
    trend.delta === null
  ) {
    return `${mean}; za mało danych z 60 dni przed okresem, by porównać z Twoją normą (dni: ${trend.baselineSampleCount}, potrzeba ${trend.minimumSample}).`;
  }

  const change =
    trend.delta === 0
      ? "bez zmiany"
      : formatChangePl(
          {
            mean: trend.periodMean,
            reference: trend.baselineMean,
            delta: trend.delta,
            percentDelta:
              trend.baselineMean === 0
                ? null
                : round2((trend.delta / Math.abs(trend.baselineMean)) * 100),
          },
          trend.unit,
        );

  return `${mean} wobec normy ${formatValuePl(trend.baselineMean, trend.unit)} (${change}): ${DIRECTION_PL[trend.direction]}.`;
};

export const computeSignalTrend = (
  telemetryHistory: ReadonlyArray<DailyTelemetry>,
  signal: BaselineSignal,
  period: DayPeriod,
): SignalTrend => {
  const { label, unit } = SIGNAL_METADATA[signal];
  const points = pointsOf(telemetryHistory, signal, period);

  const baseline = computeBaselineStats(
    pointsOf(telemetryHistory, signal, {
      from: shiftDay(period.from, -BASELINE_WINDOW_DAYS),
      to: shiftDay(period.from, -1),
    }).map((point) => point.value),
  );

  const mean = meanOf(points.map((point) => point.value));
  const periodMean = mean === null ? null : round2(mean);
  const latest = points.at(-1);
  const ready = baseline.status === "ready" && baseline.mean !== null;

  const delta =
    periodMean !== null && ready && baseline.mean !== null
      ? round2(periodMean - baseline.mean)
      : null;

  const deviation =
    periodMean !== null && ready && baseline.mean !== null
      ? computeDeviation(periodMean, baseline.mean, baseline.standardDeviation)
      : null;

  const trend = {
    signal,
    label,
    unit,
    sampleCount: points.length,
    latestDay: latest?.day ?? null,
    latestValue: latest?.value ?? null,
    periodMean,
    ewma: computeEwma(points),
    baselineMean: baseline.mean,
    baselineStandardDeviation: baseline.standardDeviation,
    baselineSampleCount: baseline.sampleCount,
    minimumSample: baseline.minimumSample,
    windowDays: BASELINE_WINDOW_DAYS,
    delta,
    deviation,
    direction: directionOf(delta, deviation, PERIOD_DEVIATION_THRESHOLD),
  };

  return { ...trend, summary: trendSummary(trend) };
};

const groupFindings = (
  dated: ReadonlyArray<{ readonly day: Day; readonly finding: Finding }>,
): ReadonlyArray<PeriodFinding> => {
  const byRule = new Map<string, Array<{ readonly day: Day; readonly finding: Finding }>>();

  for (const entry of dated) {
    byRule.set(entry.finding.ruleId, [...(byRule.get(entry.finding.ruleId) ?? []), entry]);
  }

  return [...byRule.values()]
    .flatMap((entries) => {
      const latest = entries.at(-1);

      return latest === undefined
        ? []
        : [
            {
              ruleId: latest.finding.ruleId,
              pillar: latest.finding.pillar,
              severity: maxSeverity(entries.map((entry) => entry.finding.severity)),
              title: latest.finding.title,
              days: entries.map((entry) => entry.day),
              latest: latest.finding,
            },
          ];
    })
    .toSorted(
      (left, right) =>
        SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity] ||
        right.days.length - left.days.length ||
        left.ruleId.localeCompare(right.ruleId),
    );
};

const periodPillars = (
  dailyPillars: ReadonlyArray<ReadonlyArray<PillarAssessment>>,
  findings: ReadonlyArray<PeriodFinding>,
  hasReadyBaseline: boolean,
  hasTrainingData: boolean,
  hasBodyData: boolean,
): ReadonlyArray<PillarAssessment> => {
  const pillars: Array<Pillar> = [];

  for (const day of dailyPillars) {
    for (const assessed of day) {
      if (!pillars.includes(assessed.pillar)) {
        pillars.push(assessed.pillar);
      }
    }
  }

  const pillarHasData: Readonly<Record<Pillar, boolean>> = {
    health: hasReadyBaseline,
    well_being: hasReadyBaseline,
    training: hasReadyBaseline || hasTrainingData,
    body_composition: hasReadyBaseline || hasBodyData,
  };

  return pillars.map((pillar) => {
    const pillarFindings = findings.filter((finding) => finding.pillar === pillar);
    const hasPillarData = pillarHasData[pillar];

    const verdict =
      pillarFindings.length > 0
        ? `${pillarFindings.map((finding) => `${finding.title} (${countDaysPl(finding.days.length)})`).join("; ")}.`
        : hasPillarData
          ? "W tym okresie bez wniosków: sygnały tego filaru mieściły się w Twojej 60-dniowej normie."
          : "Za mało danych do oceny filaru: zbieramy Twoją 60-dniową normę (minimum 7 dni pomiarów).";

    return {
      pillar,
      severity: maxSeverity(pillarFindings.map((finding) => finding.severity)),
      verdict,
      findingCount: pillarFindings.reduce((sum, finding) => sum + finding.days.length, 0),
    };
  });
};

const periodTagCorrelations = (
  checkIns: ReadonlyArray<CheckIn>,
  telemetry: ReadonlyArray<DailyTelemetry>,
): PeriodTagCorrelations => {
  const correlations = computeTagCorrelations({ checkIns, telemetry });
  const confirmed = correlations.filter((correlation) => correlation.status === "ready");
  const tags = [...new Set(correlations.map((correlation) => correlation.tag))];

  const collecting = tags.flatMap((tag) => {
    if (confirmed.some((correlation) => correlation.tag === tag)) {
      return [];
    }

    const forTag = correlations.filter((correlation) => correlation.tag === tag);

    return [
      {
        tag,
        nWith: Math.max(...forTag.map((correlation) => correlation.nWith)),
        nWithout: Math.max(...forTag.map((correlation) => correlation.nWithout)),
      },
    ];
  });

  return { minimumRequired: MINIMUM_SAMPLE, confirmed, collecting };
};

const periodContext = (checkIns: ReadonlyArray<CheckIn>, days: number): PeriodContext => {
  const tagDays = new Map<Tag, number>();

  for (const checkIn of checkIns) {
    for (const tag of new Set(checkIn.tags)) {
      tagDays.set(tag, (tagDays.get(tag) ?? 0) + 1);
    }
  }

  const topTags: ReadonlyArray<TagCount> = [...tagDays.entries()]
    .map(([tag, count]) => ({ tag, days: count }))
    .toSorted((left, right) => right.days - left.days || left.tag.localeCompare(right.tag, "pl"))
    .slice(0, TOP_TAGS);

  const energies = checkIns.flatMap((checkIn) => (checkIn.energy === null ? [] : [checkIn.energy]));

  const soreness = checkIns.flatMap((checkIn) =>
    checkIn.soreness === null ? [] : [checkIn.soreness],
  );

  const averageEnergy = meanOf(energies);
  const averageSoreness = meanOf(soreness);

  return {
    checkInDays: checkIns.length,
    coverage: days === 0 ? 0 : round2(checkIns.length / days),
    topTags,
    averageEnergy: averageEnergy === null ? null : round2(averageEnergy),
    energyDays: energies.length,
    averageSoreness: averageSoreness === null ? null : round2(averageSoreness),
    sorenessDays: soreness.length,
  };
};

const periodVerdict = (
  period: DayPeriod,
  statuses: ReadonlyArray<DayStatus>,
  findings: ReadonlyArray<PeriodFinding>,
  hasReadyBaseline: boolean,
): string => {
  const telemetryDays = statuses.filter((status) => status.hasTelemetry).length;
  const range = `${period.from} – ${period.to}`;
  const coverage = `Pomiary z zegarka: ${telemetryDays} z ${countDaysPl(statuses.length)}.`;

  if (telemetryDays === 0 && findings.length === 0) {
    return `Brak pomiarów z zegarka w okresie ${range}, więc nie ma czego ocenić. Zsynchronizuj zegarek albo wybierz inny okres.`;
  }

  const [lead, ...others] = findings;

  if (lead !== undefined) {
    const rest =
      others.length === 0
        ? ""
        : ` Poza tym: ${others.map((finding) => `${finding.title.toLowerCase()} (${countDaysPl(finding.days.length)})`).join(", ")}.`;

    return `W okresie ${range} najważniejszy wniosek to: ${lead.title.toLowerCase()} (${countDaysPl(lead.days.length)}).${rest} ${coverage}`;
  }

  if (!hasReadyBaseline) {
    return `Za mało danych do oceny okresu ${range}: zbieramy Twoją 60-dniową normę (minimum 7 dni pomiarów). ${coverage}`;
  }

  return `W okresie ${range} kluczowe sygnały mieściły się w Twojej 60-dniowej normie, bez żadnych wniosków. ${coverage}`;
};

export const assemblePeriodDiagnosis = (input: PeriodDiagnosisInput): PeriodDiagnosis => {
  const bodyInput = input.body ?? EMPTY_BODY_INPUT;
  const trainingInput = input.training ?? EMPTY_TRAINING_INPUT;
  const days = enumeratePeriod(input.period);
  const evaluatedDays = days.map((day) => evaluateDay(input, day));
  const statuses = evaluatedDays.map((entry) => entry.status);

  const assessedDays = evaluatedDays.filter((entry) => entry.status.hasTelemetry);

  const hasReadyBaseline = assessedDays.some((entry) =>
    entry.evaluated.baselines.some((baseline) => baseline.status === "ready"),
  );

  const findings = groupFindings(
    evaluatedDays.flatMap((entry) =>
      entry.evaluated.assessment.findings.map((finding) => ({ day: entry.status.day, finding })),
    ),
  );

  const body = summarizePeriodBody(bodyInput, input.period);
  const training = summarizePeriodTraining(trainingInput, input.period);

  const hasTrainingData =
    training.strengthSessionCount > 0 || trainingInput.strengthSessions.length > 0;

  const hasBodyData =
    body.weighInCount > 0 ||
    body.waistMeasurementCount > 0 ||
    body.latestWeightTrendKg !== null ||
    body.latestWaistCm !== null;

  const pillars = periodPillars(
    evaluatedDays.map((entry) => entry.evaluated.assessment.pillarStatuses),
    findings,
    hasReadyBaseline,
    hasTrainingData,
    hasBodyData,
  );

  const periodCheckIns = input.checkIns.filter(
    (checkIn) => checkIn.day >= input.period.from && checkIn.day <= input.period.to,
  );

  const experiments = input.experiments
    .filter(({ experiment }) => experimentOverlapsPeriod(experiment, input.period))
    .map(({ experiment, adherence }) =>
      computeExperimentReport({
        experiment,
        adherence,
        telemetry: input.telemetryHistory,
        today: input.today,
      }),
    );

  return new PeriodDiagnosis({
    from: input.period.from,
    to: input.period.to,
    days: days.length,
    telemetryDays: assessedDays.length,
    overallSeverity: maxSeverity([
      ...statuses.flatMap((status) => (status.severity === null ? [] : [status.severity])),
      ...findings.map((finding) => finding.severity),
    ]),
    verdict: periodVerdict(input.period, statuses, findings, hasReadyBaseline),
    pillars,
    pillarsNotAssessed: pillarsNotAssessedOf(pillars),
    dayStatuses: statuses,
    trends: TREND_SIGNALS.map((signal) =>
      computeSignalTrend(input.telemetryHistory, signal, input.period),
    ),
    findings,
    tagCorrelations: periodTagCorrelations(periodCheckIns, input.telemetryHistory),
    context: periodContext(periodCheckIns, days.length),
    body,
    training,
    experiments,
    computedAt: input.computedAt,
  });
};
