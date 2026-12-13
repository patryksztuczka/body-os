import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import {
  Activity,
  ActivityId,
  ExternalActivityId,
  MetricSeries,
  MetricSeriesDay,
  SyncSummary,
} from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Match, Ref, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import type { HttpBody } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { CheckIns, Drinks } from "../context/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TrainingClient } from "../training/index.ts";
import { TelemetryClient, TelemetryHttpClientLayer } from "./telemetry-client.ts";
import { biomarkerSeries, syncTelemetryNow } from "./telemetry.atoms.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const textOf = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => new TextDecoder().decode(bytes)),
    Match.orElse(() => ""),
  );

const apiAnswering = (seen: Ref.Ref<ReadonlyArray<Seen>>, response: (url: URL) => Response) =>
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
      ]).pipe(Effect.as(HttpClientResponse.fromWeb(request, response(url)))),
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

const telemetry = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  TelemetryHttpClientLayer.pipe(
    Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]),
  );

const from = Day.make("2026-12-01");

const to = Day.make("2026-12-06");

const range = { from, to } as const;

const METRIC_SERIES = JSON.stringify(
  Schema.encodeSync(MetricSeries)(
    new MetricSeries({
      range,
      days: [
        new MetricSeriesDay({
          day: to,
          core: {
            hrvAverage: 58,
            restingHeartRate: 51,
            firstHalfNightHeartRate: 53,
            allDayStress: 28,
            nightStress: 19,
            firstHalfNightStress: 21,
            sleepDurationSeconds: 27900,
            sleepOnsetAt: DateTime.makeUnsafe("2026-12-05T23:00:00.000Z"),
            wakeAt: DateTime.makeUnsafe("2026-12-06T06:45:00.000Z"),
            skinTemperatureDeviationCelsius: 0.1,
            respirationRate: 14.2,
            steps: 9400,
            trainingLoad: 64,
          },
          secondary: {
            deepSleepSeconds: 5400,
            lightSleepSeconds: 15900,
            remSleepSeconds: 6600,
            awakeSleepSeconds: 600,
            bodyBatteryHigh: 91,
            bodyBatteryLow: 24,
            bodyBatteryCharged: 68,
            bodyBatteryDrained: 67,
            sleepScore: 84,
            activeKilocalories: null,
            moderateIntensityMinutes: null,
            vigorousIntensityMinutes: null,
            highStressSeconds: null,
            sleepAwakeCount: null,
          },
        }),
      ],
    }),
  ),
);

const ACTIVITIES = JSON.stringify(
  Schema.encodeSync(Schema.Struct({ activities: Schema.Array(Activity) }))({
    activities: [
      new Activity({
        id: ActivityId.make("00000000-0000-4000-8000-0000000000a1"),
        userId: UserId.make("00000000-0000-4000-8000-000000000001"),
        provider: "garmin",
        externalActivityId: ExternalActivityId.make("run-1"),
        day: to,
        activityType: "running",
        name: "Easy run",
        startedAt: DateTime.makeUnsafe("2026-12-06T17:00:00.000Z"),
        endedAt: DateTime.makeUnsafe("2026-12-06T17:40:00.000Z"),
        durationSeconds: 2400,
        distanceMeters: 7000,
        averageHeartRate: 140,
        maxHeartRate: 158,
        trainingLoad: 95,
        aerobicTrainingEffect: 3,
        anaerobicTrainingEffect: 0.5,
        calories: 490,
        hrZone1Seconds: null,
        hrZone2Seconds: null,
        hrZone3Seconds: null,
        hrZone4Seconds: null,
        hrZone5Seconds: null,
        elevationGainMeters: null,
        averagePowerWatts: null,
        rawFitObjectKey: null,
        syncedAt: DateTime.makeUnsafe("2026-12-06T18:00:00.000Z"),
      }),
    ],
  }),
);

const SYNC_SUMMARY = JSON.stringify(
  Schema.encodeSync(SyncSummary)(
    new SyncSummary({
      provider: "garmin",
      range,
      syncedDays: 3,
      syncedActivities: 2,
      syncedAt: DateTime.makeUnsafe("2026-12-06T07:15:00.000Z"),
    }),
  ),
);

describe("TelemetryHttpClientLayer", () => {
  it.effect("reads the biomarker series for a DayRange from the api", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* TelemetryClient.use((client) => client.getBiomarkerSeries(range)).pipe(
        Effect.provide(telemetry(apiAnswering(seen, () => json(200, METRIC_SERIES)))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/telemetry/metrics?from=2026-12-01&to=2026-12-06"]],
      );
      assert.deepStrictEqual(found.range, range);
      assert.strictEqual(found.days.length, 1);
      assert.strictEqual(found.days[0]?.core.hrvAverage, 58);
      assert.strictEqual(found.days[0]?.secondary.sleepScore, 84);
    }),
  );

  it.effect("lists the watch's Activities for a DayRange from the api", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* TelemetryClient.use((client) => client.listActivities(range)).pipe(
        Effect.provide(telemetry(apiAnswering(seen, () => json(200, ACTIVITIES)))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/telemetry/activities?from=2026-12-01&to=2026-12-06"]],
      );
      assert.deepStrictEqual(
        found.map(({ activityType, distanceMeters }) => [activityType, distanceMeters]),
        [["running", 7000]],
      );
    }),
  );

  it.effect("posts a watch sync request and decodes the SyncSummary", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const summary = yield* TelemetryClient.use((client) => client.syncNow).pipe(
        Effect.provide(telemetry(apiAnswering(seen, () => json(200, SYNC_SUMMARY)))),
      );

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url, "http://api.test/api/telemetry/sync");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {});
      assert.strictEqual(summary.provider, "garmin");
      assert.strictEqual(summary.syncedDays, 3);
      assert.strictEqual(summary.syncedActivities, 2);
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* TelemetryClient.use((client) => client.getBiomarkerSeries(range)).pipe(
        Effect.flip,
        Effect.provide(
          telemetry(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with TelemetryUnavailableError on a server error", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* TelemetryClient.use((client) => client.getBiomarkerSeries(range)).pipe(
        Effect.flip,
        Effect.provide(telemetry(apiAnswering(seen, () => json(500, "{}")))),
      );

      assert.strictEqual(error._tag, "TelemetryUnavailableError");
    }),
  );

  it.effect("fails with TelemetryUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* TelemetryClient.use((client) => client.getBiomarkerSeries(range)).pipe(
        Effect.flip,
        Effect.provide(telemetry(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "TelemetryUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});

describe("telemetry atoms", () => {
  it.effect("reads the biomarker series again after syncing telemetry", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const api = TelemetryHttpClientLayer.pipe(
        Layer.provide([
          ApiOrigin.layer("http://api.test"),
          apiAnswering(seen, (url) =>
            json(200, url.pathname.endsWith("/sync") ? SYNC_SUMMARY : METRIC_SERIES),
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
                  Layer.mock(BodyClient, {}),
                  Layer.mock(CheckIns, {}),
                  Layer.mock(DiagnosticsClient, {}),
                  Layer.mock(Drinks, {}),
                  Layer.mock(SignInMethodsClient, {}),
                  Layer.mock(McpClientDirectory, {}),
                  Layer.mock(TrainingClient, {}),
                  Layer.mock(NutritionClient, {}),
                ),
              ),
            ],
          }),
        ),
        (registry) => Effect.sync(() => registry.dispose()),
      );

      const atom = biomarkerSeries(range);
      assert.strictEqual(atom, biomarkerSeries({ from, to }));

      yield* Effect.sync(() => registry.mount(atom));
      const found = yield* AtomRegistry.getResult(registry, atom);
      assert.strictEqual(found.days[0]?.core.restingHeartRate, 51);

      yield* Effect.sync(() => registry.mount(syncTelemetryNow));
      registry.set(syncTelemetryNow, undefined);
      const synced = yield* AtomRegistry.getResult(registry, syncTelemetryNow);
      assert.strictEqual(synced.syncedDays, 3);

      yield* AtomRegistry.getResult(registry, atom);

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => `${method} ${new URL(url).pathname}`),
        ["GET /api/telemetry/metrics", "POST /api/telemetry/sync", "GET /api/telemetry/metrics"],
      );
    }),
  );
});
