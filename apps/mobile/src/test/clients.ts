import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient } from "@body-os/client-runtime/body";
import { CheckIns } from "@body-os/client-runtime/context";
import type { CheckInsApi } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import type { DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import {
  Consents,
  McpClientDirectory,
  SignInMethodsClient,
} from "@body-os/client-runtime/identity";
import { TrainingClient, TrainingUnavailableError } from "@body-os/client-runtime/training";
import type { TrainingClientApi } from "@body-os/client-runtime/training";
import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
} from "@body-os/domain/body/body-and-labs";
import { BUILT_IN_TAGS } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { TrainingLoad } from "@body-os/domain/training/training-load";
import { Effect, Layer, Option } from "effect";

import { cockpitFor, correlationReportOf } from "./diagnostics.ts";

const emptyBodyAndLabs = new BodyAndLabs({
  bodyProfile: Option.none(),
  weight: new WeightSummary({
    weightTrend: [],
    trendKg: Option.none(),
    weeklyChangeKg: Option.none(),
  }),
  circumferences: new CircumferenceSummary({
    latest: [],
    history: [],
    whtr: Option.none(),
    usNavyEstimatePercent: Option.none(),
  }),
  labPanels: [],
});

export const noDiagnostics: Partial<DiagnosticsClientApi> = {
  getDailyCockpit: (day) => Effect.succeed(cockpitFor(day)),
  getTagCorrelations: Effect.succeed(correlationReportOf([])),
  listExperiments: Effect.succeed([]),
};

const nothingTrained: Partial<TrainingClientApi> = {
  listExercises: Effect.succeed([]),
  listTemplates: Effect.succeed([]),
  getTrainingLoad: () =>
    Effect.succeed(
      new TrainingLoad({
        weekStart: Day.make("2026-11-30"),
        weekEnd: Day.make("2026-12-06"),
        weeklyVolume: [],
        recentSessions: [],
        e1rmProgression: [],
      }),
    ),
  getDailyCockpit: Effect.fail(new TrainingUnavailableError({ reason: "no cockpit in tests" })),
};

export const clientsWith = (
  checkIns: Partial<CheckInsApi>,
  diagnostics: Partial<DiagnosticsClientApi> = noDiagnostics,
  training: Partial<TrainingClientApi> = nothingTrained,
): ClientLayer =>
  Layer.mergeAll(
    Layer.mock(BodyClient, { getBodyAndLabs: Effect.succeed(emptyBodyAndLabs) }),
    Layer.mock(CheckIns, checkIns),
    Layer.mock(DiagnosticsClient, diagnostics),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(Consents, {}),
    Layer.mock(TrainingClient, training),
  );

export const noCheckIns: Partial<CheckInsApi> = {
  get: (day) => Effect.fail(new CheckInNotFoundError({ day })),
  listTags: Effect.succeed(BUILT_IN_TAGS),
};

export const nothingLogged: ClientLayer = clientsWith(noCheckIns);
