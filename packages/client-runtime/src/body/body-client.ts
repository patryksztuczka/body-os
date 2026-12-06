import { Api } from "@body-os/domain/api";
import type { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import type { BodyProfile } from "@body-os/domain/body/body-profile";
import type {
  LogBodyMeasurement,
  LogLabResults,
  SetBodyProfile,
} from "@body-os/domain/body/body.contracts";
import type { AssessedLabPanel } from "@body-os/domain/body/lab-panel";
import { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import { Context, Effect, Layer, Option } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { BodyUnavailableError } from "./body-client.errors.ts";

export type BodyMeasurementsInput = typeof LogBodyMeasurement.input.Type;

export type BodyMeasurements = typeof LogBodyMeasurement.output.Type;

export type BodyProfileInput = typeof SetBodyProfile.input.Type;

export type LabPanelInput = typeof LogLabResults.input.Type;

export type BodyClientError = BodyUnavailableError | UnauthorizedError;

export interface BodyClientApi {
  readonly getBodyAndLabs: Effect.Effect<BodyAndLabs, BodyClientError>;
  readonly logBodyMeasurement: (
    input: BodyMeasurementsInput,
  ) => Effect.Effect<BodyMeasurements, BodyClientError>;
  readonly setBodyProfile: (input: BodyProfileInput) => Effect.Effect<BodyProfile, BodyClientError>;
  readonly logLabResults: (
    input: LabPanelInput,
  ) => Effect.Effect<AssessedLabPanel, BodyClientError>;
}

export class BodyClient extends Context.Service<BodyClient, BodyClientApi>()(
  "body-os/client-runtime/body/BodyClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new BodyUnavailableError({ reason: error.message }));

export const BodyHttpClientLayer = Layer.effect(
  BodyClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });

    const refused = (error: UnauthorizedError) => Effect.andThen(expire, Effect.fail(error));

    const settle = <A, R>(
      call: Effect.Effect<
        A,
        | UnauthorizedError
        | { readonly _tag: "AuthenticationUnavailableError"; readonly message: string }
        | { readonly _tag: "HttpClientError"; readonly message: string }
        | { readonly _tag: "SchemaError"; readonly message: string },
        R
      >,
    ) =>
      call.pipe(
        Effect.catchTags({
          UnauthorizedError: refused,
          AuthenticationUnavailableError: unavailable,
          HttpClientError: unavailable,
          SchemaError: unavailable,
        }),
      );

    return BodyClient.of({
      getBodyAndLabs: settle(client.body.getBodyAndLabs({ query: { since: Option.none() } })).pipe(
        Effect.withSpan("BodyClient.getBodyAndLabs"),
      ),
      logBodyMeasurement: Effect.fn("BodyClient.logBodyMeasurement")((payload) =>
        settle(client.body.logBodyMeasurement({ payload })),
      ),
      setBodyProfile: Effect.fn("BodyClient.setBodyProfile")((payload) =>
        settle(client.body.setBodyProfile({ payload })),
      ),
      logLabResults: Effect.fn("BodyClient.logLabResults")((payload) =>
        settle(client.body.logLabResults({ payload })),
      ),
    });
  }),
);
