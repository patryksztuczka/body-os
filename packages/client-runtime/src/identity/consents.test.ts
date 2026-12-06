import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { Consents, ConsentsHttpLayer } from "./consents.ts";

const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const apiAnswering = (urls: Ref.Ref<ReadonlyArray<string>>, response: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(urls, (seen) => [...seen, url.href]).pipe(
        Effect.as(HttpClientResponse.fromWeb(request, response())),
      ),
    ),
  );

const apiUnreachable = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ request, description: "connection refused" }),
      }),
    ),
  ),
);

const countingExpiries = (expiries: Ref.Ref<number>) =>
  Layer.succeed(SessionExpiry, { expire: Ref.update(expiries, (count) => count + 1) });

const consents = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  ConsentsHttpLayer.pipe(Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]));

const list = Consents.use((client) => client.list);

const CONSENT_ROW = JSON.stringify([
  {
    id: "consent-1",
    clientId: "client-1",
    userId: "user-alice",
    referenceId: null,
    scopes: ["openid", "offline_access"],
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
  },
]);

describe("ConsentsHttpLayer", () => {
  it.effect("lists the signed-in User's Consents from better-auth", () =>
    Effect.gen(function* () {
      const urls = yield* Ref.make<ReadonlyArray<string>>([]);

      const found = yield* list.pipe(
        Effect.provide(consents(apiAnswering(urls, () => json(200, CONSENT_ROW)))),
      );

      assert.deepStrictEqual(yield* Ref.get(urls), [
        "http://api.test/api/auth/oauth2/get-consents",
      ]);
      assert.deepStrictEqual(
        found.map((consent) => [
          consent.clientId,
          consent.scopes,
          DateTime.formatIso(consent.createdAt),
        ]),
        [["client-1", ["openid", "offline_access"], "2026-12-01T09:00:00.000Z"]],
      );
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const urls = yield* Ref.make<ReadonlyArray<string>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* list.pipe(
        Effect.flip,
        Effect.provide(
          consents(
            apiAnswering(urls, () => json(401, "{}")),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with ConsentsUnavailableError on a server error", () =>
    Effect.gen(function* () {
      const urls = yield* Ref.make<ReadonlyArray<string>>([]);

      const error = yield* list.pipe(
        Effect.flip,
        Effect.provide(consents(apiAnswering(urls, () => json(500, "{}")))),
      );

      assert.strictEqual(error._tag, "ConsentsUnavailableError");
    }),
  );

  it.effect("fails with ConsentsUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* list.pipe(
        Effect.flip,
        Effect.provide(consents(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "ConsentsUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});
