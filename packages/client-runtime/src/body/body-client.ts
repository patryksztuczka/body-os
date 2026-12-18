import { Api } from "@body-os/domain/api";
import type { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import type { BodyProfile } from "@body-os/domain/body/body-profile";
import type {
  DeleteCircumference,
  DeleteWeighIn,
  LogBodyMeasurement,
  LogLabResults,
  ReplaceCircumferencesForDay,
  SetBodyProfile,
  UpdateWeighIn,
} from "@body-os/domain/body/body.contracts";
import type {
  AppleHealthWeighInTimeFixedError,
  WeighInCoveredByAppleHealthError,
} from "@body-os/domain/body/body.errors";
import type { Circumference } from "@body-os/domain/body/circumference";
import type { AssessedLabPanel } from "@body-os/domain/body/lab-panel";
import type { WeighIn } from "@body-os/domain/body/weigh-in";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import { Context, Effect, Layer, Option } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { BodyUnavailableError } from "./body-client.errors.ts";

export type BodyMeasurementsInput = typeof LogBodyMeasurement.input.Type;

export type BodyMeasurements = typeof LogBodyMeasurement.output.Type;

export type BodyProfileInput = typeof SetBodyProfile.input.Type;

export type LabPanelInput = typeof LogLabResults.input.Type;

export type ReplaceCircumferencesInput = typeof ReplaceCircumferencesForDay.input.Type;

export type DeleteCircumferenceInput = typeof DeleteCircumference.input.Type;

export type UpdateWeighInInput = typeof UpdateWeighIn.input.Type;

export type DeleteWeighInInput = typeof DeleteWeighIn.input.Type;

export type BodyClientError = BodyUnavailableError | UnauthorizedError;

export interface BodyClientApi {
  readonly getBodyAndLabs: Effect.Effect<BodyAndLabs, BodyClientError>;
  readonly logBodyMeasurement: (
    input: BodyMeasurementsInput,
  ) => Effect.Effect<BodyMeasurements, WeighInCoveredByAppleHealthError | BodyClientError>;
  readonly setBodyProfile: (input: BodyProfileInput) => Effect.Effect<BodyProfile, BodyClientError>;
  readonly logLabResults: (
    input: LabPanelInput,
  ) => Effect.Effect<AssessedLabPanel, BodyClientError>;
  readonly replaceCircumferencesForDay: (
    input: ReplaceCircumferencesInput,
  ) => Effect.Effect<ReadonlyArray<Circumference>, BodyClientError>;
  readonly deleteCircumference: (
    input: DeleteCircumferenceInput,
  ) => Effect.Effect<void, BodyClientError>;
  readonly updateWeighIn: (
    input: UpdateWeighInInput,
  ) => Effect.Effect<
    WeighIn,
    WeighInCoveredByAppleHealthError | AppleHealthWeighInTimeFixedError | BodyClientError
  >;
  readonly deleteWeighIn: (input: DeleteWeighInInput) => Effect.Effect<void, BodyClientError>;
}

export class BodyClient extends Context.Service<BodyClient, BodyClientApi>()(
  "body-os/client-runtime/body/BodyClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new BodyUnavailableError({ reason: error.message }));

const transportFailures = {
  AuthenticationUnavailableError: unavailable,
  HttpClientError: unavailable,
  SchemaError: unavailable,
} as const;

export const BodyHttpClientLayer = Layer.effect(
  BodyClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    return BodyClient.of({
      getBodyAndLabs: client.body
        .getBodyAndLabs({ query: { since: Option.none() } })
        .pipe(
          Effect.catchTags(transportFailures),
          reportingExpiry,
          Effect.withSpan("BodyClient.getBodyAndLabs"),
        ),
      logBodyMeasurement: Effect.fn("BodyClient.logBodyMeasurement")((payload) =>
        client.body
          .logBodyMeasurement({ payload })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      setBodyProfile: Effect.fn("BodyClient.setBodyProfile")((payload) =>
        client.body
          .setBodyProfile({ payload })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      logLabResults: Effect.fn("BodyClient.logLabResults")((payload) =>
        client.body
          .logLabResults({ payload })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      replaceCircumferencesForDay: Effect.fn("BodyClient.replaceCircumferencesForDay")((input) =>
        client.body
          .replaceCircumferencesForDay({
            params: { day: input.day },
            payload: { targetDay: input.targetDay, circumferences: input.circumferences },
          })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      deleteCircumference: Effect.fn("BodyClient.deleteCircumference")((input) =>
        client.body
          .deleteCircumference({ params: { day: input.day }, query: { site: input.site } })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      updateWeighIn: Effect.fn("BodyClient.updateWeighIn")((input) =>
        client.body
          .updateWeighIn({ payload: input })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
      deleteWeighIn: Effect.fn("BodyClient.deleteWeighIn")((input) =>
        client.body
          .deleteWeighIn({ query: input })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry),
      ),
    });
  }),
);
