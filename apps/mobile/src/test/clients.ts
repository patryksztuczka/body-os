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
import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
} from "@body-os/domain/body/body-and-labs";
import { BUILT_IN_TAGS } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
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

export const clientsWith = (
  checkIns: Partial<CheckInsApi>,
  diagnostics: Partial<DiagnosticsClientApi> = noDiagnostics,
): ClientLayer =>
  Layer.mergeAll(
    Layer.mock(BodyClient, { getBodyAndLabs: Effect.succeed(emptyBodyAndLabs) }),
    Layer.mock(CheckIns, checkIns),
    Layer.mock(DiagnosticsClient, diagnostics),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(Consents, {}),
  );

export const noCheckIns: Partial<CheckInsApi> = {
  get: (day) => Effect.fail(new CheckInNotFoundError({ day })),
  listTags: Effect.succeed(BUILT_IN_TAGS),
};

export const nothingLogged: ClientLayer = clientsWith(noCheckIns);
