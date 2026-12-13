import { countDays, enumerateDays, TelemetryProvider } from "@body-os/core/telemetry";
import type { ProviderDailyTelemetry } from "@body-os/core/telemetry";
import { WorkoutSyncProvider } from "@body-os/core/training";
import {
  Activity,
  Day,
  ExternalActivityId,
  MetricSeries,
  SyncSummary,
} from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { StrengthSession } from "@body-os/domain/training/strength-session";
import { WatchPullSummary } from "@body-os/domain/training/watch-sync";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema } from "effect";

import { bob, layerSeededPostgres, serveApp } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolError, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const providerDay = (day: Day): ProviderDailyTelemetry => ({
  day,
  payloadHash: `hash-${day}`,
  coreMetrics: {
    hrvAverage: 62,
    hrvSamples: [{ recordedAt: DateTime.makeUnsafe(`${day}T02:00:00.000Z`), value: 60 }],
    restingHeartRate: 48,
    firstHalfNightHeartRate: 52,
    allDayStress: 27,
    nightStress: 14,
    firstHalfNightStress: 17,
    sleepDurationSeconds: 27_000,
    sleepOnsetAt: DateTime.makeUnsafe(`${day}T00:30:00.000Z`),
    wakeAt: DateTime.makeUnsafe(`${day}T08:00:00.000Z`),
    skinTemperatureDeviationCelsius: 0.2,
    respirationRate: 13.5,
    steps: 9_100,
    trainingLoad: null,
  },
  secondaryMetrics: {
    deepSleepSeconds: 5_400,
    lightSleepSeconds: 15_000,
    remSleepSeconds: 6_000,
    awakeSleepSeconds: 600,
    bodyBatteryHigh: 90,
    bodyBatteryLow: 25,
    bodyBatteryCharged: 65,
    bodyBatteryDrained: 60,
    sleepScore: 84,
    activeKilocalories: 580,
    moderateIntensityMinutes: 32,
    vigorousIntensityMinutes: 18,
    highStressSeconds: 1_500,
    sleepAwakeCount: 3,
  },
});

const GarminFake = Layer.mock(TelemetryProvider)({
  kind: "garmin",
  readRange: (userId, range) =>
    userId === bob.id
      ? Effect.fail(new TelemetryProviderConnectionNotFoundError({ userId, provider: "garmin" }))
      : Effect.succeed({
          days: enumerateDays(range).map(providerDay),
          activities: [
            {
              externalActivityId: ExternalActivityId.make(`run-${range.from}`),
              day: range.from,
              activityType: "running",
              name: "Easy run",
              startedAt: DateTime.makeUnsafe(`${range.from}T17:00:00.000Z`),
              endedAt: DateTime.makeUnsafe(`${range.from}T17:40:00.000Z`),
              durationSeconds: 2_400,
              distanceMeters: 7_000,
              averageHeartRate: 140,
              maxHeartRate: 158,
              trainingLoad: 95,
              aerobicTrainingEffect: 3,
              anaerobicTrainingEffect: 0.5,
              calories: 490,
              hrZone1Seconds: 240,
              hrZone2Seconds: 1_320,
              hrZone3Seconds: 600,
              hrZone4Seconds: 180,
              hrZone5Seconds: 60,
              elevationGainMeters: 72,
              averagePowerWatts: 235,
              rawFitObjectKey: null,
            },
          ],
        }),
  readActivityFile: () => Effect.succeedNone,
});

const serve = serveApp(GarminFake);

const LiftingFake = Layer.mock(TelemetryProvider)({
  kind: "garmin",
  readRange: (_userId, range) =>
    Effect.succeed({
      days: [],
      activities: [
        {
          externalActivityId: ExternalActivityId.make(`lifting-${range.to}`),
          day: range.to,
          activityType: "strength_training",
          name: "Siłownia",
          startedAt: DateTime.makeUnsafe(`${range.to}T17:00:00.000Z`),
          endedAt: DateTime.makeUnsafe(`${range.to}T18:00:00.000Z`),
          durationSeconds: 3_600,
          distanceMeters: null,
          averageHeartRate: 110,
          maxHeartRate: 150,
          trainingLoad: 40,
          aerobicTrainingEffect: 1,
          anaerobicTrainingEffect: 1,
          calories: null,
          hrZone1Seconds: null,
          hrZone2Seconds: null,
          hrZone3Seconds: null,
          hrZone4Seconds: null,
          hrZone5Seconds: null,
          elevationGainMeters: null,
          averagePowerWatts: null,
          rawFitObjectKey: null,
        },
      ],
    }),
  readActivityFile: () => Effect.succeedNone,
});

const WatchFake = Layer.mock(WorkoutSyncProvider)({
  readActivityStrengthData: () =>
    Effect.succeed({
      externalWorkoutId: null,
      perceivedExertion: 7,
      sets: [
        {
          garminCategory: "BENCH_PRESS",
          garminExerciseName: "BARBELL_BENCH_PRESS",
          reps: 8,
          loadKg: 80,
          wktStepIndex: null,
        },
      ],
    }),
});

const GarminDown = Layer.mock(TelemetryProvider)({
  kind: "garmin",
  readRange: () =>
    Effect.fail(
      new TelemetryProviderUnavailableError({
        provider: "garmin",
        operation: "readRange",
        reason: "HTTP 503",
      }),
    ),
});

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const pullDrafts = (cookie: SessionCookie, body: { readonly [key: string]: Json }) =>
  new Request("http://localhost/api/training/sync/pull", {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const DraftList = Schema.Struct({ drafts: Schema.Array(StrengthSession) });

const ActivityList = Schema.Struct({ activities: Schema.Array(Activity) });

const draftsOfAlice = () =>
  new Request("http://localhost/api/training/workout-drafts", {
    headers: { cookie: "session=alice" },
  });

const api = (
  cookie: SessionCookie,
  method: "GET" | "POST",
  path: string,
  body?: { readonly [key: string]: Json },
) =>
  new Request(`http://localhost/api/telemetry${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const ALICE = "Bearer alice-token";

const BOB = "Bearer bob-token";

describe("Telemetry capabilities on Postgres", () => {
  layer(layerSeededPostgres)((it) => {
    it.effect("syncs a range of Days over HttpApi and serves them as a metric series", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const synced = yield* send(
          handler,
          api("session=alice", "POST", "/sync", { from: "2026-11-01", to: "2026-11-05" }),
        );

        const summary = yield* json(SyncSummary, synced);

        const series = yield* json(
          MetricSeries,
          yield* send(
            handler,
            api("session=alice", "GET", "/metrics?from=2026-11-02&to=2026-11-30"),
          ),
        );

        const forBob = yield* json(
          MetricSeries,
          yield* send(handler, api("session=bob", "GET", "/metrics?from=2026-11-01&to=2026-11-30")),
        );

        assert.strictEqual(synced.status, 200);
        assert.strictEqual(summary.syncedDays, 5);
        assert.strictEqual(summary.syncedActivities, 1);
        assert.deepStrictEqual(
          series.days.map((day) => day.day),
          ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"],
        );
        assert.strictEqual(series.days[0]?.core.hrvAverage, 62);
        assert.strictEqual(series.days[0]?.core.nightStress, 14);
        assert.strictEqual(series.days[0]?.secondary.sleepScore, 84);
        assert.strictEqual(series.days[0]?.secondary.activeKilocalories, 580);
        assert.strictEqual(series.days[0]?.secondary.moderateIntensityMinutes, 32);
        assert.strictEqual(series.days[0]?.secondary.vigorousIntensityMinutes, 18);
        assert.strictEqual(series.days[0]?.secondary.highStressSeconds, 1_500);
        assert.strictEqual(series.days[0]?.secondary.sleepAwakeCount, 3);
        assert.isFalse("hrvSamples" in (series.days[0]?.core ?? {}));
        assert.deepStrictEqual(forBob.days, []);
      }),
    );

    it.effect(
      "refuses an inverted range, a too long Sync and answers 404 without a connection",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          const inverted = yield* send(
            handler,
            api("session=alice", "POST", "/sync", { from: "2026-11-05", to: "2026-11-01" }),
          );

          const tooLong = yield* send(
            handler,
            api("session=alice", "POST", "/sync", { from: "2026-01-01", to: "2026-03-01" }),
          );

          const tooLongSeries = yield* send(
            handler,
            api("session=alice", "GET", "/metrics?from=2024-01-01&to=2026-01-01"),
          );

          const notConnected = yield* send(
            handler,
            api("session=bob", "POST", "/sync", { from: "2026-11-01", to: "2026-11-01" }),
          );

          assert.strictEqual(inverted.status, 400);
          assert.strictEqual(tooLong.status, 422);
          assert.strictEqual(tooLongSeries.status, 422);
          assert.strictEqual(notConnected.status, 404);
        }),
    );

    it.effect("serves the synced Activities over HttpApi and MCP, each User only their own", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          api("session=alice", "POST", "/sync", { from: "2026-08-03", to: "2026-08-04" }),
        );

        const listed = yield* json(
          ActivityList,
          yield* send(
            handler,
            api("session=alice", "GET", "/activities?from=2026-08-01&to=2026-08-31"),
          ),
        );

        const forBob = yield* json(
          ActivityList,
          yield* send(
            handler,
            api("session=bob", "GET", "/activities?from=2026-08-01&to=2026-08-31"),
          ),
        );

        const inverted = yield* send(
          handler,
          api("session=alice", "GET", "/activities?from=2026-08-31&to=2026-08-01"),
        );

        const { result } = yield* read(
          ToolResult(ActivityList),
          yield* send(
            handler,
            callTool(ALICE, "body_os.list_activities", { from: "2026-08-03", to: "2026-08-03" }),
          ),
        );

        assert.deepStrictEqual(
          listed.activities.map(({ day, activityType, distanceMeters }) => [
            day,
            activityType,
            distanceMeters,
          ]),
          [[Day.make("2026-08-03"), "running", 7_000]],
        );
        assert.deepStrictEqual(forBob.activities, []);
        assert.strictEqual(inverted.status, 400);
        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual(
          result.structuredContent.activities.map(({ externalActivityId }) => externalActivityId),
          [ExternalActivityId.make("run-2026-08-03")],
        );
      }),
    );

    it.effect("turns a synced strength Activity into one Workout Draft", () =>
      Effect.gen(function* () {
        const handler = yield* serveApp(LiftingFake, WatchFake);
        const range = { from: "2026-09-01", to: "2026-09-02" };

        yield* send(handler, api("session=alice", "POST", "/sync", range));
        yield* send(handler, api("session=alice", "POST", "/sync", range));

        const { drafts } = yield* json(DraftList, yield* send(handler, draftsOfAlice()));

        assert.deepStrictEqual(
          drafts.map(({ day, perceivedExertion }) => [day, perceivedExertion]),
          [[Day.make("2026-09-02"), 7]],
        );
      }),
    );

    it.effect("reads fresh Activities before it looks for Workout Drafts", () =>
      Effect.gen(function* () {
        const handler = yield* serveApp(LiftingFake, WatchFake);

        const pull = Effect.gen(function* () {
          const response = yield* send(
            handler,
            pullDrafts("session=alice", { day: "2026-07-02", days: 2 }),
          );

          assert.strictEqual(response.status, 200);

          return yield* json(WatchPullSummary, response);
        });

        const first = yield* pull;
        const second = yield* pull;

        assert.deepStrictEqual(
          first.drafts.map(({ day, status }) => [day, status]),
          [[Day.make("2026-07-02"), "draft"]],
        );
        assert.deepStrictEqual(second.drafts, []);
      }),
    );

    it.effect("says why the watch cannot be read instead of finding no Workout Drafts", () =>
      Effect.gen(function* () {
        const offline = yield* serveApp(GarminDown, WatchFake);
        const request = { day: "2026-07-10", days: 1 };
        const notConnected = yield* send(yield* serve, pullDrafts("session=bob", request));
        const unavailable = yield* send(offline, pullDrafts("session=alice", request));

        assert.strictEqual(notConnected.status, 424);
        assert.strictEqual((yield* json(ErrorTag, notConnected))._tag, "WorkoutSyncAuthError");
        assert.strictEqual(unavailable.status, 503);
        assert.strictEqual(
          (yield* json(ErrorTag, unavailable))._tag,
          "WorkoutSyncUnavailableError",
        );
      }),
    );

    it.effect("finishes the Sync when the watch workouts cannot be read", () =>
      Effect.gen(function* () {
        const handler = yield* serveApp(LiftingFake);

        const synced = yield* send(
          handler,
          api("session=alice", "POST", "/sync", { from: "2026-08-01", to: "2026-08-01" }),
        );

        const summary = yield* json(SyncSummary, synced);

        assert.strictEqual(synced.status, 200);
        assert.strictEqual(summary.syncedActivities, 1);
      }),
    );

    it.effect("syncs the last 3 Days through MCP when no range is given", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const { result } = yield* read(
          ToolResult(SyncSummary),
          yield* send(handler, callTool(ALICE, "body_os.sync_telemetry_now", {})),
        );

        assert.isFalse(result.isError ?? false);
        assert.strictEqual(result.structuredContent.syncedDays, 3);
        assert.strictEqual(countDays(result.structuredContent.range), 3);
      }),
    );

    it.effect("reads the series through MCP and reports a missing connection as a tool error", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          callTool(ALICE, "body_os.sync_telemetry_now", { from: "2026-10-10", to: "2026-10-11" }),
        );

        const { result } = yield* read(
          ToolResult(MetricSeries),
          yield* send(
            handler,
            callTool(ALICE, "body_os.get_biomarker_series", {
              from: "2026-10-10",
              to: "2026-10-11",
            }),
          ),
        );

        const forBob = yield* read(
          ToolError,
          yield* send(handler, callTool(BOB, "body_os.sync_telemetry_now", {})),
        );

        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual(
          result.structuredContent.days.map((day) => day.day),
          [Day.make("2026-10-10"), Day.make("2026-10-11")],
        );
        assert.strictEqual(result.structuredContent.days[1]?.core.restingHeartRate, 48);
        assert.strictEqual(result.structuredContent.days[1]?.secondary.activeKilocalories, 580);
        assert.strictEqual(
          result.structuredContent.days[1]?.secondary.moderateIntensityMinutes,
          32,
        );
        assert.strictEqual(
          result.structuredContent.days[1]?.secondary.vigorousIntensityMinutes,
          18,
        );
        assert.strictEqual(result.structuredContent.days[1]?.secondary.highStressSeconds, 1_500);
        assert.strictEqual(result.structuredContent.days[1]?.secondary.sleepAwakeCount, 3);
        assert.include(
          forBob.result.content[0]?.text ?? "",
          "TelemetryProviderConnectionNotFoundError",
        );
      }),
    );
  });
});
