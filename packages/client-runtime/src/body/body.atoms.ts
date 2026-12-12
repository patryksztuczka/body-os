import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { BodyClient } from "./body-client.ts";
import type {
  BodyMeasurementsInput,
  BodyProfileInput,
  DeleteCircumferenceInput,
  DeleteWeighInInput,
  LabPanelInput,
  ReplaceCircumferencesInput,
  UpdateWeighInInput,
} from "./body-client.ts";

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

export const replaceCircumferencesForDay = clientRuntime.fn(
  (input: ReplaceCircumferencesInput) =>
    BodyClient.use((client) => client.replaceCircumferencesForDay(input)),
  { reactivityKeys: bodyReactivity },
);

export const deleteCircumference = clientRuntime.fn(
  (input: DeleteCircumferenceInput) =>
    BodyClient.use((client) => client.deleteCircumference(input)),
  { reactivityKeys: bodyReactivity },
);

export const updateWeighIn = clientRuntime.fn(
  (input: UpdateWeighInInput) => BodyClient.use((client) => client.updateWeighIn(input)),
  { reactivityKeys: bodyReactivity },
);

export const deleteWeighIn = clientRuntime.fn(
  (input: DeleteWeighInInput) => BodyClient.use((client) => client.deleteWeighIn(input)),
  { reactivityKeys: bodyReactivity },
);
