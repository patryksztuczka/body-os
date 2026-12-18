import {
  AppleHealthWeighInTimeFixedError,
  WeighInCoveredByAppleHealthError,
} from "@body-os/domain/body/body.errors";
import { Day } from "@body-os/domain/body/day";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Match, Option, Ref, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { HttpBody } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { CheckIns, Drinks } from "../context/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
import { TrainingClient } from "../training/index.ts";
import { BodyClient, BodyHttpClientLayer } from "./body-client.ts";
import {
  bodyAndLabs,
  deleteCircumference,
  deleteWeighIn,
  logBodyMeasurement,
  replaceCircumferencesForDay,
  updateWeighIn,
} from "./body.atoms.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const textOf = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => new TextDecoder().decode(bytes)),
    Match.orElse(() => ""),
  );

const apiAnswering = (
  seen: Ref.Ref<ReadonlyArray<Seen>>,
  response: (url: URL, method: string) => Response,
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(seen, (requests) => [
        ...requests,
        {
          method: request.method,
          url: url.href,
          body: textOf(request.body),
        },
      ]).pipe(Effect.as(HttpClientResponse.fromWeb(request, response(url, request.method)))),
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

const body = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  BodyHttpClientLayer.pipe(Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]));

const BODY_AND_LABS = JSON.stringify({
  bodyProfile: { heightCm: 180, sex: "male" },
  weight: {
    weightTrend: [
      {
        weighIn: { takenAt: "2026-12-05T06:30:00.000Z", weightKg: 82.4, source: "apple-health" },
        trendKg: 82.4,
      },
    ],
    trendKg: 82.4,
    supersededWeighIns: [],
  },
  circumferences: {
    latest: [{ day: "2026-12-05", site: "waist", centimetres: 86 }],
    history: [{ day: "2026-12-05", site: "waist", centimetres: 86 }],
    whtr: 0.478,
  },
  labPanels: [],
});

const MEASUREMENTS = JSON.stringify({
  weighIns: [{ takenAt: "2026-12-06T07:00:00.000Z", weightKg: 82.1, source: "manual" }],
  circumferences: [],
});

const REPLACED_CIRCUMFERENCES = JSON.stringify([
  { day: "2026-12-04", site: "waist", centimetres: 85.2 },
]);

const UPDATED_WEIGH_IN = JSON.stringify({
  takenAt: "2026-12-06T07:15:00.000Z",
  weightKg: 81.9,
  source: "manual",
});

const morningWeighIn = new WeighIn({
  takenAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
  weightKg: 82.1,
  source: "manual",
  biaReading: Option.none(),
});

describe("BodyHttpClientLayer", () => {
  it.effect("reads the body profile, the Weight Trend and the Circumferences from the api", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* BodyClient.use((client) => client.getBodyAndLabs).pipe(
        Effect.provide(body(apiAnswering(seen, () => json(200, BODY_AND_LABS)))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/body"]],
      );
      assert.deepStrictEqual(
        Option.map(found.bodyProfile, (profile) => profile.heightCm),
        Option.some(180),
      );
      assert.deepStrictEqual(found.weight.trendKg, Option.some(82.4));
      assert.deepStrictEqual(found.circumferences.whtr, Option.some(0.478));
      assert.deepStrictEqual(
        found.circumferences.latest.map((circumference) => [
          circumference.site,
          circumference.centimetres,
        ]),
        [["waist", 86]],
      );
    }),
  );

  it.effect("posts Weigh-ins and Circumferences to the measurements endpoint", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const saved = yield* BodyClient.use((client) =>
        client.logBodyMeasurement({ weighIns: [morningWeighIn] }),
      ).pipe(Effect.provide(body(apiAnswering(seen, () => json(200, MEASUREMENTS)))));

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url, "http://api.test/api/body/measurements");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        weighIns: [{ takenAt: "2026-12-06T07:00:00.000Z", weightKg: 82.1, source: "manual" }],
      });
      assert.deepStrictEqual(
        saved.weighIns.map((weighIn) => weighIn.weightKg),
        [82.1],
      );
    }),
  );

  it.effect("puts the body profile", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const profile = yield* BodyClient.use((client) =>
        client.setBodyProfile({ heightCm: 180, sex: "male" }),
      ).pipe(
        Effect.provide(body(apiAnswering(seen, () => json(200, '{"heightCm":180,"sex":"male"}')))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url, body }) => [method, url, JSON.parse(body)]),
        [["PUT", "http://api.test/api/body/profile", { heightCm: 180, sex: "male" }]],
      );
      assert.strictEqual(profile.sex, "male");
    }),
  );

  it.effect("replaces circumferences for a day and passes targetDay when moving days", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const saved = yield* BodyClient.use((client) =>
        client.replaceCircumferencesForDay({
          day: Day.make("2026-12-05"),
          targetDay: Option.some(Day.make("2026-12-04")),
          circumferences: [{ site: "waist", centimetres: 85.2 }],
        }),
      ).pipe(Effect.provide(body(apiAnswering(seen, () => json(200, REPLACED_CIRCUMFERENCES)))));

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, "http://api.test/api/body/circumferences/2026-12-05");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        targetDay: "2026-12-04",
        circumferences: [{ site: "waist", centimetres: 85.2 }],
      });
      assert.deepStrictEqual(
        saved.map((item) => [item.day, item.site, item.centimetres]),
        [["2026-12-04", "waist", 85.2]],
      );
    }),
  );

  it.effect("deletes circumferences for a day with and without a site filter", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* BodyClient.use((client) =>
        Effect.all([
          client.deleteCircumference({ day: Day.make("2026-12-05"), site: Option.none() }),
          client.deleteCircumference({ day: Day.make("2026-12-05"), site: Option.some("waist") }),
        ]),
      ).pipe(Effect.provide(body(apiAnswering(seen, () => new Response(null, { status: 204 })))));

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [
          ["DELETE", "http://api.test/api/body/circumferences/2026-12-05"],
          ["DELETE", "http://api.test/api/body/circumferences/2026-12-05?site=waist"],
        ],
      );
    }),
  );

  it.effect("updates a weigh-in via PUT /api/body/weigh-ins", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const updated = yield* BodyClient.use((client) =>
        client.updateWeighIn({
          originalTakenAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
          weighIn: new WeighIn({
            takenAt: DateTime.makeUnsafe("2026-12-06T07:15:00.000Z"),
            weightKg: 81.9,
            source: "manual",
            biaReading: Option.none(),
          }),
        }),
      ).pipe(Effect.provide(body(apiAnswering(seen, () => json(200, UPDATED_WEIGH_IN)))));

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, "http://api.test/api/body/weigh-ins");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        originalTakenAt: "2026-12-06T07:00:00.000Z",
        weighIn: { takenAt: "2026-12-06T07:15:00.000Z", weightKg: 81.9, source: "manual" },
      });
      assert.strictEqual(updated.weightKg, 81.9);
      assert.strictEqual(DateTime.formatIso(updated.takenAt), "2026-12-06T07:15:00.000Z");
    }),
  );

  it.effect("deletes a weigh-in via DELETE /api/body/weigh-ins with takenAt query", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* BodyClient.use((client) =>
        client.deleteWeighIn({ takenAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z") }),
      ).pipe(Effect.provide(body(apiAnswering(seen, () => new Response(null, { status: 204 })))));

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["DELETE", "http://api.test/api/body/weigh-ins?takenAt=2026-12-06T07%3A00%3A00.000Z"]],
      );
    }),
  );

  it.effect("passes the Apple Health Weigh-in that covers a manual one through to the caller", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const refusal = JSON.stringify(
        yield* Schema.encodeEffect(WeighInCoveredByAppleHealthError)(
          new WeighInCoveredByAppleHealthError({
            takenAt: morningWeighIn.takenAt,
            appleHealthWeighIn: new WeighIn({
              takenAt: DateTime.makeUnsafe("2026-12-06T06:22:41.318Z"),
              weightKg: 82.4,
              source: "apple-health",
              biaReading: Option.none(),
            }),
          }),
        ),
      );

      const error = yield* BodyClient.use((client) =>
        client.logBodyMeasurement({ weighIns: [morningWeighIn] }),
      ).pipe(Effect.flip, Effect.provide(body(apiAnswering(seen, () => json(409, refusal)))));

      assert.instanceOf(error, WeighInCoveredByAppleHealthError);
      assert.strictEqual(error.appleHealthWeighIn.weightKg, 82.4);
    }),
  );

  it.effect("passes a refused time change of an Apple Health Weigh-in through", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const refusal = JSON.stringify(
        yield* Schema.encodeEffect(AppleHealthWeighInTimeFixedError)(
          new AppleHealthWeighInTimeFixedError({ takenAt: morningWeighIn.takenAt }),
        ),
      );

      const error = yield* BodyClient.use((client) =>
        client.updateWeighIn({ originalTakenAt: morningWeighIn.takenAt, weighIn: morningWeighIn }),
      ).pipe(Effect.flip, Effect.provide(body(apiAnswering(seen, () => json(422, refusal)))));

      assert.strictEqual(error._tag, "AppleHealthWeighInTimeFixedError");
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* BodyClient.use((client) => client.getBodyAndLabs).pipe(
        Effect.flip,
        Effect.provide(
          body(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with BodyUnavailableError on a server error", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* BodyClient.use((client) =>
        client.logBodyMeasurement({
          circumferences: [],
        }),
      ).pipe(Effect.flip, Effect.provide(body(apiAnswering(seen, () => json(500, "{}")))));

      assert.strictEqual(error._tag, "BodyUnavailableError");
    }),
  );

  it.effect("fails with BodyUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* BodyClient.use((client) => client.getBodyAndLabs).pipe(
        Effect.flip,
        Effect.provide(body(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "BodyUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});

describe("body atoms", () => {
  it.effect("reads the body again after a measurement is logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const api = BodyHttpClientLayer.pipe(
        Layer.provide([
          ApiOrigin.layer("http://api.test"),
          apiAnswering(seen, (url) =>
            json(200, url.pathname.endsWith("/measurements") ? MEASUREMENTS : BODY_AND_LABS),
          ),
        ]),
      );

      const registry = yield* Effect.acquireRelease(
        Effect.sync(() =>
          AtomRegistry.make({
            initialValues: [
              Atom.initialValue(
                clientLayer,
                Layer.mergeAll(
                  api,
                  Layer.mock(CheckIns, {}),
                  Layer.mock(DiagnosticsClient, {}),
                  Layer.mock(Drinks, {}),
                  Layer.mock(SignInMethodsClient, {}),
                  Layer.mock(McpClientDirectory, {}),
                  Layer.mock(TelemetryClient, {}),
                  Layer.mock(TrainingClient, {}),
                  Layer.mock(NutritionClient, {}),
                ),
              ),
            ],
          }),
        ),
        (registry) => Effect.sync(() => registry.dispose()),
      );

      yield* Effect.sync(() => registry.mount(bodyAndLabs));
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      registry.set(logBodyMeasurement, {
        circumferences: [],
      });
      yield* AtomRegistry.getResult(registry, logBodyMeasurement);
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => `${method} ${new URL(url).pathname}`),
        ["GET /api/body", "POST /api/body/measurements", "GET /api/body"],
      );
    }),
  );

  it.effect("reads the body again after editing or deleting circumferences and weigh-ins", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const api = BodyHttpClientLayer.pipe(
        Layer.provide([
          ApiOrigin.layer("http://api.test"),
          apiAnswering(seen, (url, method) => {
            if (method === "DELETE") return new Response(null, { status: 204 });

            if (method === "PUT" && url.pathname.includes("/circumferences/")) {
              return json(200, REPLACED_CIRCUMFERENCES);
            }

            if (method === "PUT" && url.pathname.endsWith("/weigh-ins")) {
              return json(200, UPDATED_WEIGH_IN);
            }

            return json(200, BODY_AND_LABS);
          }),
        ]),
      );

      const registry = yield* Effect.acquireRelease(
        Effect.sync(() =>
          AtomRegistry.make({
            initialValues: [
              Atom.initialValue(
                clientLayer,
                Layer.mergeAll(
                  api,
                  Layer.mock(CheckIns, {}),
                  Layer.mock(DiagnosticsClient, {}),
                  Layer.mock(Drinks, {}),
                  Layer.mock(SignInMethodsClient, {}),
                  Layer.mock(McpClientDirectory, {}),
                  Layer.mock(TelemetryClient, {}),
                  Layer.mock(TrainingClient, {}),
                  Layer.mock(NutritionClient, {}),
                ),
              ),
            ],
          }),
        ),
        (registry) => Effect.sync(() => registry.dispose()),
      );

      yield* Effect.sync(() => registry.mount(bodyAndLabs));
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      registry.set(replaceCircumferencesForDay, {
        day: Day.make("2026-12-05"),
        targetDay: Option.none(),
        circumferences: [{ site: "waist", centimetres: 85.2 }],
      });
      yield* AtomRegistry.getResult(registry, replaceCircumferencesForDay);
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      registry.set(deleteCircumference, {
        day: Day.make("2026-12-05"),
        site: Option.none(),
      });
      yield* AtomRegistry.getResult(registry, deleteCircumference);
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      registry.set(updateWeighIn, {
        originalTakenAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
        weighIn: morningWeighIn,
      });
      yield* AtomRegistry.getResult(registry, updateWeighIn);
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      registry.set(deleteWeighIn, {
        takenAt: DateTime.makeUnsafe("2026-12-06T07:00:00.000Z"),
      });
      yield* AtomRegistry.getResult(registry, deleteWeighIn);
      yield* AtomRegistry.getResult(registry, bodyAndLabs);

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => `${method} ${new URL(url).pathname}`),
        [
          "GET /api/body",
          "PUT /api/body/circumferences/2026-12-05",
          "GET /api/body",
          "DELETE /api/body/circumferences/2026-12-05",
          "GET /api/body",
          "PUT /api/body/weigh-ins",
          "GET /api/body",
          "DELETE /api/body/weigh-ins",
          "GET /api/body",
        ],
      );
    }),
  );
});
