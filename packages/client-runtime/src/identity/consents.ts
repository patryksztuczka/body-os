import { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import { ConsentId } from "@body-os/domain/identity/consent";
import { McpClientId } from "@body-os/domain/identity/mcp-client";
import { Context, Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { ConsentsUnavailableError } from "./consents.errors.ts";

export class Consent extends Schema.Class<Consent, { readonly brand: unique symbol }>("Consent")({
  id: ConsentId,
  clientId: McpClientId,
  scopes: Schema.Array(Schema.String),
  createdAt: Schema.DateTimeUtcFromString,
}) {}

export type ConsentsError = ConsentsUnavailableError | UnauthorizedError;

export interface ConsentsApi {
  readonly list: Effect.Effect<ReadonlyArray<Consent>, ConsentsError>;
}

export class Consents extends Context.Service<Consents, ConsentsApi>()(
  "body-os/client-runtime/identity/Consents",
) {}

const unavailable = (error: { readonly message: string }) =>
  new ConsentsUnavailableError({ reason: error.message });

export const ConsentsHttpLayer = Layer.effect(
  Consents,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const http = yield* HttpClient.HttpClient;
    const { expire } = yield* SessionExpiry;

    const list = Effect.gen(function* () {
      const response = yield* http
        .execute(
          HttpClientRequest.get(`${origin}/api/auth/oauth2/get-consents`).pipe(
            HttpClientRequest.acceptJson,
          ),
        )
        .pipe(Effect.mapError(unavailable));

      if (response.status === 401) {
        yield* expire;

        return yield* new UnauthorizedError();
      }

      return yield* HttpClientResponse.filterStatusOk(response).pipe(
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Consent))),
        Effect.mapError(unavailable),
      );
    }).pipe(Effect.withSpan("Consents.list"));

    return Consents.of({ list });
  }),
);
