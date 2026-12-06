import { Tag } from "@body-os/domain/context/check-in";
import { DAY_STRIP_DAYS, DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { ExperimentDay } from "@body-os/domain/diagnostics/daily-cockpit";
import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  ExperimentReport,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import type { ExperimentStatus } from "@body-os/domain/diagnostics/experiment";
import { TagCorrelation, TagCorrelationReport } from "@body-os/domain/diagnostics/tag-correlation";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

const computedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

export const shiftDay = (day: Day, days: number): Day =>
  Day.make(DateTime.formatIsoDate(DateTime.add(DateTime.makeUnsafe(day), { days })));

type CockpitFields = ConstructorParameters<typeof DailyCockpit>[0];

export const cockpitFor = (day: Day, fields: Partial<CockpitFields> = {}): DailyCockpit =>
  new DailyCockpit({
    day,
    overallSeverity: "ok",
    headline: "Brak danych z zegarka",
    verdict: "Zsynchronizuj zegarek, żeby zobaczyć, jak stoi Twój organizm.",
    facts: [
      {
        signal: "sleep_duration",
        label: "Sen",
        value: null,
        unit: "min",
        baselineMean: null,
        delta: null,
        deviation: null,
        direction: "insufficient_data",
        summary: "Brak pomiaru",
      },
      {
        signal: "night_stress",
        label: "Stres nocny",
        value: null,
        unit: "pts",
        baselineMean: null,
        delta: null,
        deviation: null,
        direction: "insufficient_data",
        summary: "Brak pomiaru",
      },
      {
        signal: "resting_heart_rate",
        label: "Tętno spoczynkowe",
        value: null,
        unit: "bpm",
        baselineMean: null,
        delta: null,
        deviation: null,
        direction: "insufficient_data",
        summary: "Brak pomiaru",
      },
    ],
    pillars: [],
    pillarsNotAssessed: ["health", "well_being", "training", "body_composition"],
    findings: [],
    checkIn: { logged: false, checkIn: null },
    experiments: [],
    evidence: [],
    insufficientSignals: [],
    dayStrip: Array.from({ length: DAY_STRIP_DAYS }, (_, index) => ({
      day: shiftDay(day, index - DAY_STRIP_DAYS + 1),
      completeness: 0,
      hasTelemetry: false,
      hasCheckIn: false,
      severity: null,
    })),
    computedAt,
    ...fields,
  });

export const experimentId = ExperimentId.make("5d6e3c1a-9b2f-4c7e-8a1d-2f3b4c5d6e7f");

export const experimentOf = (
  fields: {
    readonly id?: ExperimentId;
    readonly startDay?: Day;
    readonly endDay?: Day;
    readonly status?: ExperimentStatus;
    readonly intervention?: string;
    readonly targetSignals?: ReadonlyArray<BaselineSignal>;
  } = {},
): Experiment =>
  new Experiment({
    id: fields.id ?? experimentId,
    intervention: Intervention.make(fields.intervention ?? "bez ekranów po 22:00"),
    hypothesis: Hypothesis.make("Niższy stres nocny"),
    startDay: fields.startDay ?? Day.make("2026-12-01"),
    endDay: fields.endDay ?? Day.make("2026-12-14"),
    targetSignals: fields.targetSignals ?? ["night_stress"],
    status: fields.status ?? "active",
    notes: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

export const adherenceOf = (experiment: Experiment, day: Day, adhered: boolean) =>
  new ExperimentAdherence({
    experimentId: experiment.id,
    day,
    adhered,
    note: null,
    createdAt: computedAt,
    updatedAt: computedAt,
  });

export const experimentDayOf = (
  experiment: Experiment,
  fields: Partial<Omit<ExperimentDay, "experiment">> = {},
): ExperimentDay => ({
  experiment,
  dayOfExperiment: 6,
  plannedDays: 14,
  adherence: null,
  ...fields,
});

export const reportOf = (experiment: Experiment): ExperimentReport =>
  new ExperimentReport({
    experiment,
    baselineFrom: Day.make("2026-10-02"),
    baselineTo: Day.make("2026-11-30"),
    evaluatedFrom: experiment.startDay,
    evaluatedTo: Day.make("2026-12-06"),
    minimumRequired: 7,
    minimumSampleMet: false,
    adherence: {
      plannedDays: 14,
      elapsedDays: 6,
      loggedDays: 4,
      adheredDays: 3,
      adherenceRate: 75,
    },
    signals: [
      {
        signal: "night_stress",
        label: "Stres nocny",
        unit: "pts",
        status: "insufficient_sample",
        baselineN: 40,
        experimentN: 5,
        adheredN: 3,
        minimumRequired: 7,
        baselineMean: null,
        experimentMean: null,
        delta: null,
        percentDelta: null,
        adheredMean: null,
        adheredDelta: null,
        adheredPercentDelta: null,
        summary: "Brakuje jeszcze 2 nocy w trakcie eksperymentu.",
      },
    ],
    summary: "Za mało danych, żeby ocenić eksperyment.",
  });

export const correlationOf = (
  tag: string,
  fields: Partial<ConstructorParameters<typeof TagCorrelation>[0]> = {},
): TagCorrelation =>
  new TagCorrelation({
    tag: Tag.make(tag),
    signal: "night_stress",
    label: "Stres nocny",
    unit: "pts",
    status: "insufficient_sample",
    nWith: 3,
    nWithout: 20,
    minimumRequired: 7,
    meanWith: null,
    meanWithout: null,
    delta: null,
    percentDelta: null,
    summary: "Brakuje jeszcze 4 nocy z tagiem.",
    ...fields,
  });

export const correlationReportOf = (
  correlations: ReadonlyArray<TagCorrelation>,
): TagCorrelationReport =>
  new TagCorrelationReport({
    from: Day.make("2026-09-08"),
    to: Day.make("2026-12-06"),
    minimumRequired: 7,
    signals: ["night_stress", "hrv", "resting_heart_rate", "sleep_duration"],
    correlations,
  });
