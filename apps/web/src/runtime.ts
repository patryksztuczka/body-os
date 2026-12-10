import { ApiOrigin } from "@body-os/client-runtime/api-origin";
import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyHttpClientLayer } from "@body-os/client-runtime/body";
import { CheckInsHttpLayer, DrinksHttpLayer } from "@body-os/client-runtime/context";
import { DiagnosticsHttpClientLayer } from "@body-os/client-runtime/diagnostics";
import {
  McpClientDirectoryHttpLayer,
  SignInMethodsHttpClientLayer,
} from "@body-os/client-runtime/identity";
import { NutritionHttpClientLayer } from "@body-os/client-runtime/nutrition";
import { TelemetryHttpClientLayer } from "@body-os/client-runtime/telemetry";
import { TrainingHttpClientLayer } from "@body-os/client-runtime/training";
import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Atom } from "effect/reactivity";

const WebClientLayer: ClientLayer = Layer.mergeAll(
  SignInMethodsHttpClientLayer,
  McpClientDirectoryHttpLayer,
  BodyHttpClientLayer,
  CheckInsHttpLayer,
  DrinksHttpLayer,
  DiagnosticsHttpClientLayer,
  TelemetryHttpClientLayer,
  TrainingHttpClientLayer,
  NutritionHttpClientLayer,
).pipe(
  Layer.provide(ApiOrigin.layer(globalThis.location.origin)),
  Layer.provide(FetchHttpClient.layer),
);

export const clientAtoms = [Atom.initialValue(clientLayer, WebClientLayer)];
