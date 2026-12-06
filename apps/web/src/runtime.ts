import { ApiOrigin } from "@body-os/client-runtime/api-origin";
import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyHttpClientLayer } from "@body-os/client-runtime/body";
import { CheckInsHttpLayer } from "@body-os/client-runtime/context";
import { DiagnosticsHttpClientLayer } from "@body-os/client-runtime/diagnostics";
import {
  ConsentsHttpLayer,
  McpClientDirectoryHttpLayer,
  SignInMethodsHttpClientLayer,
} from "@body-os/client-runtime/identity";
import { TrainingHttpClientLayer } from "@body-os/client-runtime/training";
import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Atom } from "effect/reactivity";

const WebClientLayer: ClientLayer = Layer.mergeAll(
  SignInMethodsHttpClientLayer,
  McpClientDirectoryHttpLayer,
  ConsentsHttpLayer,
  BodyHttpClientLayer,
  CheckInsHttpLayer,
  DiagnosticsHttpClientLayer,
  TrainingHttpClientLayer,
).pipe(
  Layer.provide(ApiOrigin.layer(globalThis.location.origin)),
  Layer.provide(FetchHttpClient.layer),
);

export const clientAtoms = [Atom.initialValue(clientLayer, WebClientLayer)];
