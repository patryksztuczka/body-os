import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "../telemetry/day.ts";
import { DailyCockpit } from "./daily-cockpit.ts";
import {
  AdherenceDayOutsideExperimentError,
  DiagnosticsPeriodInvalidError,
  DiagnosticsPeriodTooLongError,
  ExperimentAlreadyEndedError,
  ExperimentNotFoundError,
  ExperimentPeriodInvalidError,
} from "./diagnostics.errors.ts";
import { EnergyBalance } from "./energy-balance.ts";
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
import { FoodDayGuidance } from "./food-day-guidance.ts";
import { PeriodDiagnosis } from "./period-diagnosis.ts";
import { TagCorrelationReport } from "./tag-correlation.ts";

export const GetDailyCockpit = defineContract("body_os.get_daily_cockpit", {
  title: "Get the daily cockpit",
  description:
    "Return the signed-in User's Daily Cockpit for one Day (YYYY-MM-DD; leave out `day` for today, UTC): how the body stands that Day, computed now from synced Daily Telemetry, Check-ins, Body measurements (Weight Trend and Waist) and Strength Sessions, so fresh data shows at once. Night Signals of Day D (HRV, heart rate, Night Stress, Sleep, skin temperature, respiration) come from the Night that ends on the morning of D. overallSeverity is 'ok', 'watch' or 'alert'; headline is a short Polish title and verdict a Polish sentence. facts holds three headline facts in a fixed order (Sen = sleep_duration in minutes, Stres nocny = night_stress, Tętno spoczynkowe = resting_heart_rate in bpm), each with value, baselineMean (the 60 Days before D), delta, deviation (in standard deviations), direction ('lower', 'typical', 'higher' or 'insufficient_data') and a Polish summary; a value is null when the watch did not measure it, never estimated. pillars lists all four Pillars (Health, Well-being, Training and Body Composition) and pillarsNotAssessed is empty. findings are the Findings of that Day, most severe first, each with a Polish verdict, at most one recommendation and its evidence. Food Findings come from the food log: well_being_late_meal when the last Food Entry of the day before came less than 3 hours before falling asleep and HRV or Sleep that Night is at least 1 standard deviation below the Baseline; body_composition_low_protein when protein stayed below 90% of the goal's target on 5 of the last 7 Full Days; body_composition_pace_drift when the Weight Trend has moved more than half off the Nutrition Goal's Pace for 3 weeks, with a new kcal goal in the recommendation. checkIn says whether the Check-in of D is logged and holds it. experiments lists the active Experiments whose Period covers D with dayOfExperiment, plannedDays and the Adherence of D (null when not known yet; log it with body_os.log_experiment_adherence, unless the Experiment has a foodIntervention and the food log decides it: then its source is 'computed'). evidence holds the raw numbers of each Signal against its Baseline (value, baselineMean, baselineStandardDeviation, ewma, deviation, delta, sampleCount, minimumSample 7, windowDays 60, unit); insufficientSignals lists the Signals whose Baseline has fewer than 7 Days. dayStrip holds the 7 Days ending on D, oldest first, each with completeness (0 to 1: the share of six Night Signals and the Check-in that are present), hasTelemetry, hasCheckIn and severity (null without telemetry).",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: DailyCockpit,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/cockpit" },
});

export const DiagnosePeriod = defineContract("body_os.diagnose_period", {
  title: "Diagnose a period",
  description:
    "Return the signed-in User's Period Diagnosis in one call: the Trends, Findings, Tag Correlations, Check-in context, Body summary, Training summary and Experiments of a Period. `from` and `to` (YYYY-MM-DD, both included) name the Period; leave out `to` for today (UTC) and `from` for the 14 Days that end on `to`. The Period may span at most 366 Days. overallSeverity is the most severe Day; verdict is a short Polish summary; telemetryDays counts the Days with watch data. pillars lists all four Pillars (Health, Well-being, Training and Body Composition), each with its Period verdict and findingCount (Days with a Finding), and pillarsNotAssessed is empty. dayStatuses holds every Day with completeness, hasTelemetry, hasCheckIn and severity (null without telemetry). trends holds one entry per core Signal: sampleCount (Days with a value), latestDay and latestValue, periodMean, ewma over the Period, the Baseline from the 60 Days before `from` (baselineMean, baselineStandardDeviation, baselineSampleCount), delta and deviation of periodMean against it, direction ('lower', 'typical', 'higher' or 'insufficient_data' below 7 Baseline Days) and a Polish summary. findings groups the Period's Findings by rule: the Days it fired on, its highest severity and its latest occurrence with verdict, recommendation and evidence. Food Findings come from the food log: well_being_late_meal when the last Food Entry of the day before came less than 3 hours before falling asleep and HRV or Sleep that Night is at least 1 standard deviation below the Baseline; body_composition_low_protein when protein stayed below 90% of the goal's target on 5 of the last 7 Full Days; body_composition_pace_drift when the Weight Trend has moved more than half off the Nutrition Goal's Pace for 3 weeks, with a new kcal goal in the recommendation. tagCorrelations compares the Nights after Days with each Tag against the Nights after Days without it, as body_os.get_tag_correlations does for the same Period: confirmed holds the ones with at least 7 Nights on both sides, collecting the Tags still short of that with their counts. context counts the Check-in Days, their coverage (0 to 1), the top Tags and the average Energy and Soreness. body summarizes Weigh-ins, latest EWMA Weight Trend, Weekly Change and Waist Circumference change. training summarizes Strength Sessions, Working Sets and per-Exercise e1RM and RIR progression. experiments holds the Experiment Report of every Experiment whose Period overlaps this one. Fails with DiagnosticsPeriodInvalidError when `from` is after `to` and DiagnosticsPeriodTooLongError when the Period is longer than 366 Days.",
  input: Schema.Struct({ from: Schema.optional(Day), to: Schema.optional(Day) }),
  output: PeriodDiagnosis,
  failure: Schema.Union([DiagnosticsPeriodInvalidError, DiagnosticsPeriodTooLongError]),
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/period-diagnosis" },
});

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

export const GetEnergyBalance = defineContract("body_os.get_energy_balance", {
  title: "Get the energy balance",
  description:
    "Return the signed-in User's Energy Balance: how many Calories they burn a day, worked out from what they ate and how their Weight Trend moved, never from the watch. The window is the 28 Days ending on `day` (YYYY-MM-DD, the User's local date; leave it out for today, UTC). days holds every Day of the window, oldest first, with its Intake in kcal (calories), whether it is a Full Day (full: the User closed it) and the Calories of the Nutrition Goal in force that Day (goalCalories, null without a goal). fullDays counts the Full Days and weighIns the Weigh-ins in the window. averageIntake is the mean Intake of the Full Days only (null with none), weightTrendKg the latest EWMA Weight Trend up to `day` and weightTrendChangeKg how far it moved over the window (negative is a loss; null without two Weight Trend values). expenditure is either 'Estimated' with calories (average Intake plus the Weight Trend loss times 7 700 kcal over 28 Days, rounded to 10 kcal) and goalProposals for the Paces 0, -0.25 and -0.5 kg a week, or 'BelowMinimumSample' until the window holds minimumFullDays (14) Full Days and minimumWeighIns (8) Weigh-ins: then there is no number, only fullDays and weighIns against those minimums. A Goal Proposal gives the Calories (Energy Expenditure less the Pace times 7 700 kcal over 7 Days, rounded to 50 kcal), proteinPerKilogram (the current Nutrition Goal's, else 2.0), referenceWeight (the Weight Trend) and the Derived Targets in grams; send pace, calories, proteinPerKilogram and referenceWeight to body_os.set_nutrition_goal to set it. startingGoal is the Starting Goal suggestion for a User without enough data, the Weight Trend times 30 kcal rounded to 50 kcal with pace null, or null before any Weigh-in.",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: EnergyBalance,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/energy-balance" },
});

export const GetFoodDayGuidance = defineContract("body_os.get_food_day_guidance", {
  title: "Get the food day guidance",
  description:
    "Return the guidance for the signed-in User's food log on one Day (YYYY-MM-DD, the User's local date; leave out `day` for today, UTC), worked out with fixed rules, never a model. mealCutoff is the Meal Cutoff: the time to finish eating, 3 hours before the User's usual sleep onset (the mean sleep onset of the 60 Nights before the Night after `day`, rounded to 5 minutes), with at and sleepOnsetAt in the offset of the User's latest Food Entry, a Polish label such as 'Do 20:10 · 3 h przed snem' and sampleCount; it is null until 7 Nights with a sleep onset are synced. hint is at most one Polish sentence for the Day, by priority: 'FirstUse' when the User has no Food Entry that Day and none in the last 30 Days; 'DayClosed' when the Day is a Full Day; 'OverGoal' with overBy (kcal over the Nutrition Goal) when the Intake is above the goal; 'ProteinMissing' with missingGrams and foods (up to two Recent Foods with the most protein per kcal, at least 0.05 g per kcal) when the Day has a meal and protein is at least 1 g short of the goal's protein target; else null.",
  input: Schema.Struct({ day: Schema.optional(Day) }),
  output: FoodDayGuidance,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/food-day-guidance" },
});

export const StartExperiment = defineContract("body_os.start_experiment", {
  title: "Start an experiment",
  description:
    "Start an N=1 Experiment for the signed-in User: one Intervention (what changes, 1 to 120 characters, such as 'bez ekranów po 22:00'), a hypothesis (what the User expects to see, 1 to 500 characters), the planned Period from startDay to endDay (YYYY-MM-DD, both included, 7 to 90 Days, so the Minimum Sample of 7 Nights can be met), 1 to 6 target Signals to judge it by, an optional foodIntervention and optional notes (up to 1000 characters). foodIntervention makes the Adherence come from the food log instead of being logged: 'meal_cutoff' (the Intervention 'kolacja 3 h przed snem': a Day is kept when its last Food Entry came at least 3 hours before falling asleep that Night) or 'protein_target' (the Intervention 'białko co najmniej do celu': a Full Day is kept when its protein reaches the Nutrition Goal's target). Target Signals: hrv, resting_heart_rate, first_half_night_heart_rate, all_day_stress, night_stress, first_half_night_stress, sleep_duration, sleep_midpoint, skin_temperature_deviation, respiration_rate, steps, training_load. The Experiment starts as 'active'. Log each Day's Adherence with body_os.log_experiment_adherence (not needed for a foodIntervention) and read the outcome with body_os.get_experiment_report. Fails with ExperimentPeriodInvalidError when endDay is before startDay or the Period is shorter than 7 or longer than 90 Days.",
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
    "Save whether the signed-in User kept the Intervention of an Experiment on one Day (YYYY-MM-DD, inside the Experiment's Period): adhered true or false, with an optional note of up to 280 characters. A Day has at most one Adherence per Experiment: logging the same Day again replaces it. For an Experiment with a foodIntervention the food log decides the Adherence of every Day it can (source 'computed'), and a logged one counts only on the other Days. Take experimentId from body_os.start_experiment or body_os.list_experiments. Fails with ExperimentNotFoundError when the User has no Experiment with that id and AdherenceDayOutsideExperimentError when the Day is outside its Period.",
  input: Schema.Struct({ experimentId: ExperimentId, ...NewAdherence.fields }),
  output: ExperimentAdherence,
  failure: Schema.Union([ExperimentNotFoundError, AdherenceDayOutsideExperimentError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/experiments/:experimentId/adherence/:day" },
});

export const GetExperimentReport = defineContract("body_os.get_experiment_report", {
  title: "Get an experiment's report",
  description:
    "Return the Experiment Report of one of the signed-in User's Experiments: how each target Signal moved during the Experiment against the 60 Days before startDay, and the Adherence. Night Signals (HRV, heart rate, Night Stress, Sleep, skin temperature, respiration) of Day D come from the Night that ends on Day D + 1; Steps, all-day Stress and Training Load from Day D itself. The evaluated Period runs from startDay to endDay or today (UTC), whichever comes first. For each Signal: baselineN, experimentN and adheredN (the Days with a value before, during, and during on Days the User kept the Intervention); minimumRequired (7); and status 'ready' when both baselineN and experimentN reach it. Only then does it give baselineMean, experimentMean, delta (during minus before), percentDelta (against baselineMean) and, when adheredN also reaches 7, adheredMean, adheredDelta and adheredPercentDelta; otherwise these are null. minimumSampleMet is true when every Signal is 'ready'. The Adherence counts plannedDays, elapsedDays, loggedDays, adheredDays and adherenceRate (adhered of logged Days, in percent, or null before any is logged); for an Experiment with a foodIntervention the Days the food log decides count as logged. Each Signal and the Report carry a summary in Polish. Fails with ExperimentNotFoundError when the User has no Experiment with that id.",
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
  GetDailyCockpit,
  DiagnosePeriod,
  GetTagCorrelations,
  GetEnergyBalance,
  GetFoodDayGuidance,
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
