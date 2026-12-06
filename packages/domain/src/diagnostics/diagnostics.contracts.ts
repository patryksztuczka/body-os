import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import {
  AdherenceDayOutsideExperimentError,
  DiagnosticsPeriodInvalidError,
  DiagnosticsPeriodTooLongError,
  ExperimentAlreadyEndedError,
  ExperimentNotFoundError,
  ExperimentPeriodInvalidError,
} from "./diagnostics.errors.ts";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentEnding,
  ExperimentId,
  ExperimentReport,
  ExperimentStatus,
  NewAdherence,
  NewExperiment,
} from "./experiment.ts";
import { TagCorrelationReport } from "./tag-correlation.ts";

export const GetTagCorrelations = defineContract("body_os.get_tag_correlations", {
  title: "Get the tag correlations",
  description:
    "Compare the signed-in User's Nights after Days with each Check-in Tag against the Nights after Days whose Check-in lacks it, for Night Stress, HRV, Resting Heart Rate and Sleep duration. A Tag on Day D lines up with the Night that ends on Day D + 1, so its values come from the Daily Telemetry of D + 1. Days without a Check-in count on neither side. `from` and `to` (YYYY-MM-DD, both included) are the Days the Tags were logged on; leave out `to` for today (UTC) and `from` for the 90 Days that end on `to`. The range may span at most 366 Days. Each correlation names its Tag and Signal and counts the Nights on both sides (nWith, nWithout). It has status 'ready' only when both sides reach minimumRequired (7) Nights; then it gives meanWith, meanWithout, delta (with minus without, in the Signal's unit), percentDelta (against meanWithout) and a summary in Polish. Below that its status is 'insufficient_sample', every mean and delta is null and the summary says how many Nights are still missing: never draw a conclusion from it. Fails with DiagnosticsPeriodInvalidError when `from` is after `to` and DiagnosticsPeriodTooLongError when the range is longer than 366 Days.",
  input: Schema.Struct({ from: Schema.optional(Day), to: Schema.optional(Day) }),
  output: TagCorrelationReport,
  failure: Schema.Union([DiagnosticsPeriodInvalidError, DiagnosticsPeriodTooLongError]),
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/tag-correlations" },
});

export const StartExperiment = defineContract("body_os.start_experiment", {
  title: "Start an experiment",
  description:
    "Start an N=1 Experiment for the signed-in User: one Intervention (what changes, 1 to 120 characters, such as 'bez ekranów po 22:00'), a hypothesis (what the User expects to see, 1 to 500 characters), the planned Period from startDay to endDay (YYYY-MM-DD, both included, 7 to 90 Days, so the Minimum Sample of 7 Nights can be met), 1 to 6 target Signals to judge it by and optional notes (up to 1000 characters). Target Signals: hrv, resting_heart_rate, first_half_night_heart_rate, all_day_stress, night_stress, first_half_night_stress, sleep_duration, sleep_midpoint, skin_temperature_deviation, respiration_rate, steps, training_load. The Experiment starts as 'active'. Log each Day's Adherence with body_os.log_experiment_adherence and read the outcome with body_os.get_experiment_report. Fails with ExperimentPeriodInvalidError when endDay is before startDay or the Period is shorter than 7 or longer than 90 Days.",
  input: NewExperiment,
  output: Experiment,
  failure: ExperimentPeriodInvalidError,
  http: { method: "POST", path: "/experiments", status: 201 },
});

export const ListExperiments = defineContract("body_os.list_experiments", {
  title: "List the experiments",
  description:
    "List the signed-in User's Experiments, the latest start first. Give `status` ('active', 'completed' or 'cancelled') to list only those, for example 'active' for the Experiments running now.",
  input: Schema.Struct({ status: Schema.optional(ExperimentStatus) }),
  output: Schema.Struct({ experiments: Schema.Array(Experiment) }),
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/experiments" },
});

export const LogExperimentAdherence = defineContract("body_os.log_experiment_adherence", {
  title: "Log an experiment day's adherence",
  description:
    "Save whether the signed-in User kept the Intervention of an Experiment on one Day (YYYY-MM-DD, inside the Experiment's Period): adhered true or false, with an optional note of up to 280 characters. A Day has at most one Adherence per Experiment: logging the same Day again replaces it. Take experimentId from body_os.start_experiment or body_os.list_experiments. Fails with ExperimentNotFoundError when the User has no Experiment with that id and AdherenceDayOutsideExperimentError when the Day is outside its Period.",
  input: Schema.Struct({ experimentId: ExperimentId, ...NewAdherence.fields }),
  output: ExperimentAdherence,
  failure: Schema.Union([ExperimentNotFoundError, AdherenceDayOutsideExperimentError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/experiments/:experimentId/adherence/:day" },
});

export const GetExperimentReport = defineContract("body_os.get_experiment_report", {
  title: "Get an experiment's report",
  description:
    "Return the Experiment Report of one of the signed-in User's Experiments: how each target Signal moved during the Experiment against the 60 Days before startDay, and the Adherence. Night Signals (HRV, heart rate, Night Stress, Sleep, skin temperature, respiration) of Day D come from the Night that ends on Day D + 1; Steps, all-day Stress and Training Load from Day D itself. The evaluated Period runs from startDay to endDay or today (UTC), whichever comes first. For each Signal: baselineN, experimentN and adheredN (the Days with a value before, during, and during on Days the User kept the Intervention); minimumRequired (7); and status 'ready' when both baselineN and experimentN reach it. Only then does it give baselineMean, experimentMean, delta (during minus before), percentDelta (against baselineMean) and, when adheredN also reaches 7, adheredMean, adheredDelta and adheredPercentDelta; otherwise these are null. minimumSampleMet is true when every Signal is 'ready'. The Adherence counts plannedDays, elapsedDays, loggedDays, adheredDays and adherenceRate (adhered of logged Days, in percent, or null before any is logged). Each Signal and the Report carry a summary in Polish. Fails with ExperimentNotFoundError when the User has no Experiment with that id.",
  input: Schema.Struct({ experimentId: ExperimentId }),
  output: ExperimentReport,
  failure: ExperimentNotFoundError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/experiments/:experimentId/report" },
});

export const EndExperiment = defineContract("body_os.end_experiment", {
  title: "End an experiment",
  description:
    "End one of the signed-in User's active Experiments as 'completed' (it ran its course) or 'cancelled' (it was abandoned). Its Adherence and Report stay readable. Ending it again with the same status changes nothing. Fails with ExperimentNotFoundError when the User has no Experiment with that id and ExperimentAlreadyEndedError when it already ended with the other status.",
  input: Schema.Struct({ experimentId: ExperimentId, status: ExperimentEnding }),
  output: Experiment,
  failure: Schema.Union([ExperimentNotFoundError, ExperimentAlreadyEndedError]),
  annotations: { idempotent: true },
  http: { method: "POST", path: "/experiments/:experimentId/end" },
});

export const DiagnosticsContracts = [
  GetTagCorrelations,
  StartExperiment,
  ListExperiments,
  LogExperimentAdherence,
  GetExperimentReport,
  EndExperiment,
] as const;

export class DiagnosticsHttpApi extends toHttpApiGroup("diagnostics", DiagnosticsContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/diagnostics")
  .annotateMerge(OpenApi.annotations({ title: "Diagnostics" })) {}

export const DiagnosticsToolkit = toToolkit(DiagnosticsContracts);
