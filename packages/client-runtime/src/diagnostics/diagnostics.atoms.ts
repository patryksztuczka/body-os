import type { ExperimentId, NewExperiment } from "@body-os/domain/diagnostics/experiment";
import type { Day } from "@body-os/domain/telemetry/day";
import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { bodyReactivity } from "../body/index.ts";
import { checkInReactivity } from "../context/index.ts";
import { nutritionReactivity } from "../nutrition/index.ts";
import { trainingReactivity } from "../training/index.ts";
import { DiagnosticsClient } from "./diagnostics-client.ts";
import type { AdherenceInput, ExperimentEndingInput } from "./diagnostics-client.ts";

export const diagnosticsReactivity = ["diagnostics"] as const;

const readsReactivity = [...diagnosticsReactivity, ...checkInReactivity, ...trainingReactivity];

export const dailyCockpit = Atom.family((day: Day) =>
  clientRuntime
    .atom(DiagnosticsClient.use((client) => client.getDailyCockpit(day)))
    .pipe(Atom.withReactivity(readsReactivity)),
);

const foodReadsReactivity = [...diagnosticsReactivity, ...nutritionReactivity, ...bodyReactivity];

export const energyBalance = Atom.family((day: Day) =>
  clientRuntime
    .atom(DiagnosticsClient.use((client) => client.getEnergyBalance(day)))
    .pipe(Atom.withReactivity(foodReadsReactivity)),
);

export const foodDayGuidance = Atom.family((day: Day) =>
  clientRuntime
    .atom(DiagnosticsClient.use((client) => client.getFoodDayGuidance(day)))
    .pipe(Atom.withReactivity(foodReadsReactivity)),
);

export const tagCorrelations = clientRuntime
  .atom(DiagnosticsClient.use((client) => client.getTagCorrelations))
  .pipe(Atom.withReactivity(readsReactivity));

export const experiments = clientRuntime
  .atom(DiagnosticsClient.use((client) => client.listExperiments))
  .pipe(Atom.withReactivity(readsReactivity));

export const experimentReport = Atom.family((experimentId: ExperimentId) =>
  clientRuntime
    .atom(DiagnosticsClient.use((client) => client.getExperimentReport(experimentId)))
    .pipe(Atom.withReactivity(readsReactivity)),
);

export const startExperiment = clientRuntime.fn(
  (experiment: NewExperiment) =>
    DiagnosticsClient.use((client) => client.startExperiment(experiment)),
  { reactivityKeys: diagnosticsReactivity },
);

export const logExperimentAdherence = clientRuntime.fn(
  (adherence: AdherenceInput) =>
    DiagnosticsClient.use((client) => client.logExperimentAdherence(adherence)),
  { reactivityKeys: diagnosticsReactivity },
);

export const endExperiment = clientRuntime.fn(
  (ending: ExperimentEndingInput) =>
    DiagnosticsClient.use((client) => client.endExperiment(ending)),
  { reactivityKeys: diagnosticsReactivity },
);
