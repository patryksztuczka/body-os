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
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Atom } from "effect/reactivity";

import { sessionCookie } from "./features/auth/api/auth-client.ts";
import { withSessionCookie } from "./features/auth/api/session-fetch.ts";
import { AppleHealthNativeLayer } from "./features/body/api/apple-health-native.ts";
import { appleHealthLayer } from "./features/body/index.ts";
import { nativeFoodJournal } from "./features/nutrition/api/food-journal-native.ts";
import { nativeFoodScanner } from "./features/nutrition/api/food-scanner-native.tsx";
import { foodScanner, phoneFoodJournal } from "./features/nutrition/index.ts";
import { mobileTrainingStorage } from "./features/training/api/training-storage-mobile.ts";
import { phoneTrainingStorage } from "./features/training/index.ts";
import { API_ORIGIN } from "./shared/app-config.ts";

const SessionFetchLayer = Layer.effect(
  FetchHttpClient.Fetch,
  Effect.map(FetchHttpClient.Fetch, (fetch) => withSessionCookie(fetch, sessionCookie)),
);

const MobileClientLayer: ClientLayer = Layer.mergeAll(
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
  Layer.provide(ApiOrigin.layer(API_ORIGIN)),
  Layer.provide(FetchHttpClient.layer.pipe(Layer.provide(SessionFetchLayer))),
);

export const clientAtoms = [
  Atom.initialValue(clientLayer, MobileClientLayer),
  Atom.initialValue(appleHealthLayer, AppleHealthNativeLayer),
  Atom.initialValue(foodScanner, nativeFoodScanner),
  Atom.initialValue(phoneFoodJournal, nativeFoodJournal),
  Atom.initialValue(phoneTrainingStorage, mobileTrainingStorage),
];
