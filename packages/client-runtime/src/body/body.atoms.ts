import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { BodyClient } from "./body-client.ts";
import type { BodyMeasurementsInput, BodyProfileInput, LabPanelInput } from "./body-client.ts";

export const bodyReactivity = ["body"] as const;

export const bodyAndLabs = clientRuntime
  .atom(BodyClient.use((client) => client.getBodyAndLabs))
  .pipe(Atom.withReactivity(bodyReactivity));

export const logBodyMeasurement = clientRuntime.fn(
  (input: BodyMeasurementsInput) => BodyClient.use((client) => client.logBodyMeasurement(input)),
  { reactivityKeys: bodyReactivity },
);

export const setBodyProfile = clientRuntime.fn(
  (input: BodyProfileInput) => BodyClient.use((client) => client.setBodyProfile(input)),
  { reactivityKeys: bodyReactivity },
);

export const logLabResults = clientRuntime.fn(
  (input: LabPanelInput) => BodyClient.use((client) => client.logLabResults(input)),
  { reactivityKeys: bodyReactivity },
);
