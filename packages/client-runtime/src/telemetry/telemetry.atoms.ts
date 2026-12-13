import { Day } from "@body-os/domain/telemetry/day";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { diagnosticsReactivity } from "../diagnostics/index.ts";
import { trainingDraftReactivity } from "../training/index.ts";
import { TelemetryClient } from "./telemetry-client.ts";

export const telemetryReactivity = ["telemetry"] as const;

type DayRangeKey = `${Day}..${Day}`;

const rangeOfKey = (key: DayRangeKey): DayRange => {
  const [from = "", to = ""] = key.split("..");

  return { from: Day.make(from), to: Day.make(to) };
};

const biomarkerSeriesByKey = Atom.family((key: DayRangeKey) => {
  const range = rangeOfKey(key);

  return clientRuntime
    .atom(TelemetryClient.use((client) => client.getBiomarkerSeries(range)))
    .pipe(Atom.withReactivity(telemetryReactivity));
});

export const biomarkerSeries = (range: DayRange) =>
  biomarkerSeriesByKey(`${range.from}..${range.to}`);

const activitiesByKey = Atom.family((key: DayRangeKey) => {
  const range = rangeOfKey(key);

  return clientRuntime
    .atom(TelemetryClient.use((client) => client.listActivities(range)))
    .pipe(Atom.withReactivity([...telemetryReactivity, ...trainingDraftReactivity]));
});

export const activities = (range: DayRange) => activitiesByKey(`${range.from}..${range.to}`);

export const syncTelemetryNow = clientRuntime.fn(
  () => TelemetryClient.use((client) => client.syncNow),
  {
    reactivityKeys: [...telemetryReactivity, ...diagnosticsReactivity, ...trainingDraftReactivity],
  },
);
