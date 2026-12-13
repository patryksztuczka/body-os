import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { Day } from "./day.ts";
import {
  TelemetryDayRangeTooLongError,
  TelemetryInvalidDayRangeError,
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "./telemetry.errors.ts";
import { Activity, MetricSeries, SyncSummary } from "./telemetry.ts";

export const SyncTelemetryNow = defineContract("body_os.sync_telemetry_now", {
  title: "Sync the watch now",
  description:
    "Run a Sync for the signed-in User now: fetch what their Garmin watch measured from Garmin Connect for the Days `from` to `to` (YYYY-MM-DD, both included) and store it, replacing what was stored for those Days. Leave both out to sync the last 3 Days up to today (UTC); leave out `from` to sync the 3 Days that end on `to`. A Sync may span at most 31 Days; longer history is loaded with the CLI's backfill. A Sync also runs on its own every 2 hours, so call this only when the User wants fresh data before the next one. A strength Activity it finds also becomes a Workout Draft in Training. Returns how many Days and Activities were stored. Fails with TelemetryProviderConnectionNotFoundError when the User has not connected Garmin, TelemetryProviderAuthError when Garmin refused the stored authorization (connect again with the CLI), TelemetryProviderRateLimitedError when Garmin asks to wait, and TelemetryProviderUnavailableError when Garmin did not answer.",
  input: Schema.Struct({ from: Schema.optional(Day), to: Schema.optional(Day) }),
  output: SyncSummary,
  failure: Schema.Union([
    TelemetryInvalidDayRangeError,
    TelemetryDayRangeTooLongError,
    TelemetryProviderConnectionNotFoundError,
    TelemetryProviderAuthError,
    TelemetryProviderRateLimitedError,
    TelemetryProviderUnavailableError,
  ]),
  annotations: { idempotent: true, openWorld: true },
  http: { method: "POST", path: "/sync" },
});

export const GetBiomarkerSeries = defineContract("body_os.get_biomarker_series", {
  title: "Get the watch's metrics over a range of days",
  description:
    "Return what the signed-in User's watch measured on each Day from `from` to `to` (YYYY-MM-DD, both included), oldest first. Days without stored Daily Telemetry are left out. Each Day has two groups. `core` holds the Core Metrics Diagnostics judges: HRV (average over the Night, ms), Resting Heart Rate and the first half of the Night's heart rate (bpm), all-day Stress and Night Stress (Garmin's 0 to 100 scale, also for the first half of the Night), Sleep (duration in seconds, Sleep Onset and Wake Time as UTC timestamps), Skin Temperature Deviation (degrees Celsius from the watch's own reference, never an absolute temperature), Respiration Rate (breaths per minute over the Night), Steps and Training Load. `secondary` holds context that never raises a Finding on its own: sleep stages in seconds, Body Battery, Sleep Score, watch-estimated active kilocalories, moderate and vigorous intensity minutes, high stress duration in seconds, and sleep awake count. A Day's Night is the sleep that ended on that Day's morning. Any value the watch did not record is null. The range may span at most 366 Days.",
  input: Schema.Struct({ from: Day, to: Day }),
  output: MetricSeries,
  failure: Schema.Union([TelemetryInvalidDayRangeError, TelemetryDayRangeTooLongError]),
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/metrics" },
});

export const ListActivities = defineContract("body_os.list_activities", {
  title: "List the watch's workouts over a range of days",
  description:
    "Return, as `activities`, every Activity the signed-in User's watch recorded with its Day from `from` to `to` (YYYY-MM-DD, both included), in the order they started, oldest first. `activityType` is Garmin's type key, such as `running`, `walking`, `cycling` or `strength_training`, and `name` is the title the watch gave it. `startedAt` and `endedAt` are UTC timestamps. Duration and the seconds in each heart rate zone are in seconds, distance and elevation gain in metres, average and max heart rate in bpm, average power in watts and calories in kcal. `trainingLoad` is the watch's Training Load, and the aerobic and anaerobic training effects are on Garmin's 0 to 5 scale. Any value the watch did not record is null. A strength Activity is also turned into a Workout Draft in Training, which becomes a Strength Session once the User confirms it.",
  input: Schema.Struct({ from: Day, to: Day }),
  output: Schema.Struct({ activities: Schema.Array(Activity) }),
  failure: TelemetryInvalidDayRangeError,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/activities" },
});

export const TelemetryContracts = [SyncTelemetryNow, GetBiomarkerSeries, ListActivities] as const;

export class TelemetryHttpApi extends toHttpApiGroup("telemetry", TelemetryContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/telemetry")
  .annotateMerge(OpenApi.annotations({ title: "Telemetry" })) {}

export const TelemetryToolkit = toToolkit(TelemetryContracts);
