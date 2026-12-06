import { addDays, enumerateDays, TelemetryProvider } from "@body-os/core/telemetry";
import type { ProviderDailyTelemetry } from "@body-os/core/telemetry";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentReport,
} from "@body-os/domain/diagnostics/experiment";
import { TagCorrelationReport } from "@body-os/domain/diagnostics/tag-correlation";
import { Day } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";

import { layerSeededPostgres, serveApp } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolError, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const TAGGED_DAYS: ReadonlySet<string> = new Set([
  "2026-11-01",
  "2026-11-03",
  "2026-11-05",
  "2026-11-07",
  "2026-11-09",
  "2026-11-11",
  "2026-11-13",
]);

const providerDay = (day: Day): ProviderDailyTelemetry => ({
  day,
  payloadHash: `hash-${day}`,
  coreMetrics: {
    hrvAverage: day >= "2026-06-02" && day <= "2026-06-15" ? 70 : 60,
    hrvSamples: [],
    restingHeartRate: 50,
    firstHalfNightHeartRate: 52,
    allDayStress: 25,
    nightStress: TAGGED_DAYS.has(addDays(day, -1)) ? 22 : 14,
    firstHalfNightStress: 16,
    sleepDurationSeconds: 27_000,
    sleepOnsetAt: null,
    wakeAt: null,
    skinTemperatureDeviationCelsius: 0,
    respirationRate: 14,
    steps: 9_000,
    trainingLoad: null,
  },
  secondaryMetrics: {
    deepSleepSeconds: null,
    lightSleepSeconds: null,
    remSleepSeconds: null,
    awakeSleepSeconds: null,
    bodyBatteryHigh: null,
    bodyBatteryLow: null,
    bodyBatteryCharged: null,
    bodyBatteryDrained: null,
    sleepScore: null,
  },
});

const GarminFake = Layer.mock(TelemetryProvider)({
  kind: "garmin",
  readRange: (_userId, range) =>
    Effect.succeed({ days: enumerateDays(range).map(providerDay), activities: [] }),
  readActivityFile: () => Effect.succeedNone,
});

const serve = serveApp(GarminFake);

const request = (
  cookie: SessionCookie,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: { readonly [key: string]: Json },
) =>
  new Request(`http://localhost/api${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const ExperimentList = Schema.Struct({ experiments: Schema.Array(Experiment) });

const ALICE = "Bearer alice-token";

const BOB = "Bearer bob-token";

const sync = (handler: (request: Request) => Promise<Response>, from: string, to: string) =>
  send(handler, request("session=alice", "POST", "/telemetry/sync", { from, to }));

describe("Diagnostics capabilities on Postgres", () => {
  layer(layerSeededPostgres)((it) => {
    it.effect("finds a Tag Correlation over HttpApi and MCP and holds back small samples", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* sync(handler, "2026-11-01", "2026-11-20");

        for (const day of enumerateDays({
          from: Day.make("2026-11-01"),
          to: Day.make("2026-11-14"),
        })) {
          const tags = [
            ...(TAGGED_DAYS.has(day) ? ["alkohol"] : []),
            ...(day <= "2026-11-03" ? ["sauna"] : []),
          ];

          yield* send(
            handler,
            request("session=alice", "PUT", `/context/check-ins/${day}`, { tags }),
          );
        }

        const overHttp = yield* json(
          TagCorrelationReport,
          yield* send(
            handler,
            request(
              "session=alice",
              "GET",
              "/diagnostics/tag-correlations?from=2026-11-01&to=2026-11-14",
            ),
          ),
        );

        const { result } = yield* read(
          ToolResult(TagCorrelationReport),
          yield* send(
            handler,
            callTool(ALICE, "body_os.get_tag_correlations", {
              from: "2026-11-01",
              to: "2026-11-14",
            }),
          ),
        );

        const forBob = yield* read(
          ToolResult(TagCorrelationReport),
          yield* send(
            handler,
            callTool(BOB, "body_os.get_tag_correlations", { from: "2026-11-01", to: "2026-11-14" }),
          ),
        );

        const reversed = yield* send(
          handler,
          request(
            "session=alice",
            "GET",
            "/diagnostics/tag-correlations?from=2026-11-14&to=2026-11-01",
          ),
        );

        const alcohol = overHttp.correlations.find(
          (entry) => entry.tag === "alkohol" && entry.signal === "night_stress",
        );

        const sauna = overHttp.correlations.find(
          (entry) => entry.tag === "sauna" && entry.signal === "night_stress",
        );

        assert.strictEqual(alcohol?.status, "ready");
        assert.strictEqual(alcohol?.nWith, 7);
        assert.strictEqual(alcohol?.nWithout, 7);
        assert.strictEqual(alcohol?.meanWith, 22);
        assert.strictEqual(alcohol?.meanWithout, 14);
        assert.strictEqual(alcohol?.delta, 8);
        assert.strictEqual(sauna?.status, "insufficient_sample");
        assert.strictEqual(sauna?.nWith, 3);
        assert.isNull(sauna?.meanWith);
        assert.isNull(sauna?.delta);
        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual(result.structuredContent, overHttp);
        assert.deepStrictEqual(forBob.result.structuredContent.correlations, []);
        assert.strictEqual(reversed.status, 400);
      }),
    );

    it.effect("starts an Experiment, logs its Adherence and reports on it", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* sync(handler, "2026-04-01", "2026-05-01");
        yield* sync(handler, "2026-05-02", "2026-06-01");
        yield* sync(handler, "2026-06-02", "2026-06-20");

        const startResponse = yield* send(
          handler,
          request("session=alice", "POST", "/diagnostics/experiments", {
            intervention: "bez ekranów po 22:00",
            hypothesis: "HRV wzrośnie",
            startDay: "2026-06-01",
            endDay: "2026-06-14",
            targetSignals: ["hrv"],
          }),
        );

        const started = yield* json(Experiment, startResponse);

        const tooShort = yield* send(
          handler,
          request("session=alice", "POST", "/diagnostics/experiments", {
            intervention: "zimny prysznic",
            hypothesis: "Mniej stresu",
            startDay: "2026-06-01",
            endDay: "2026-06-03",
            targetSignals: ["night_stress"],
          }),
        );

        for (const day of enumerateDays({
          from: Day.make("2026-06-01"),
          to: Day.make("2026-06-09"),
        })) {
          yield* send(
            handler,
            request(
              "session=alice",
              "PUT",
              `/diagnostics/experiments/${started.id}/adherence/${day}`,
              { adhered: day !== "2026-06-04" },
            ),
          );
        }

        const { result: loggedOverMcp } = yield* read(
          ToolResult(ExperimentAdherence),
          yield* send(
            handler,
            callTool(ALICE, "body_os.log_experiment_adherence", {
              experimentId: started.id,
              day: "2026-06-10",
              adhered: false,
              note: "Mecz do północy",
            }),
          ),
        );

        const outside = yield* send(
          handler,
          request(
            "session=alice",
            "PUT",
            `/diagnostics/experiments/${started.id}/adherence/2026-06-20`,
            { adhered: true },
          ),
        );

        const byBob = yield* send(
          handler,
          request(
            "session=bob",
            "PUT",
            `/diagnostics/experiments/${started.id}/adherence/2026-06-05`,
            { adhered: true },
          ),
        );

        const report = yield* json(
          ExperimentReport,
          yield* send(
            handler,
            request("session=alice", "GET", `/diagnostics/experiments/${started.id}/report`),
          ),
        );

        const { result: reportOverMcp } = yield* read(
          ToolResult(ExperimentReport),
          yield* send(
            handler,
            callTool(ALICE, "body_os.get_experiment_report", { experimentId: started.id }),
          ),
        );

        const [hrv] = report.signals;

        assert.strictEqual(startResponse.status, 201);
        assert.strictEqual(started.status, "active");
        assert.strictEqual(tooShort.status, 400);
        assert.strictEqual(loggedOverMcp.structuredContent.note, "Mecz do północy");
        assert.strictEqual(outside.status, 400);
        assert.strictEqual(byBob.status, 404);
        assert.strictEqual(report.evaluatedTo, "2026-06-14");
        assert.isTrue(report.minimumSampleMet);
        assert.strictEqual(hrv?.status, "ready");
        assert.strictEqual(hrv?.baselineN, 60);
        assert.strictEqual(hrv?.experimentN, 14);
        assert.strictEqual(hrv?.baselineMean, 60);
        assert.strictEqual(hrv?.experimentMean, 70);
        assert.strictEqual(hrv?.delta, 10);
        assert.strictEqual(hrv?.adheredN, 8);
        assert.strictEqual(report.adherence.loggedDays, 10);
        assert.strictEqual(report.adherence.adheredDays, 8);
        assert.strictEqual(report.adherence.adherenceRate, 80);
        assert.deepStrictEqual(reportOverMcp.structuredContent, report);
      }),
    );

    it.effect("lists Experiments by status and ends one once", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const started = yield* json(
          Experiment,
          yield* send(
            handler,
            request("session=alice", "POST", "/diagnostics/experiments", {
              intervention: "magnez wieczorem",
              hypothesis: "Dłuższy sen",
              startDay: "2026-07-01",
              endDay: "2026-07-21",
              targetSignals: ["sleep_duration", "hrv"],
            }),
          ),
        );

        const { result: startedOverMcp } = yield* read(
          ToolResult(Experiment),
          yield* send(
            handler,
            callTool(BOB, "body_os.start_experiment", {
              intervention: "spacer po kolacji",
              hypothesis: "Niższe tętno",
              startDay: "2026-07-01",
              endDay: "2026-07-10",
              targetSignals: ["resting_heart_rate"],
            }),
          ),
        );

        const ended = yield* json(
          Experiment,
          yield* send(
            handler,
            request("session=alice", "POST", `/diagnostics/experiments/${started.id}/end`, {
              status: "completed",
            }),
          ),
        );

        const conflicting = yield* send(
          handler,
          request("session=alice", "POST", `/diagnostics/experiments/${started.id}/end`, {
            status: "cancelled",
          }),
        );

        const completed = yield* json(
          ExperimentList,
          yield* send(
            handler,
            request("session=alice", "GET", "/diagnostics/experiments?status=completed"),
          ),
        );

        const { result: bobsList } = yield* read(
          ToolResult(ExperimentList),
          yield* send(handler, callTool(BOB, "body_os.list_experiments", {})),
        );

        const { result: missing } = yield* read(
          ToolError,
          yield* send(
            handler,
            callTool(BOB, "body_os.get_experiment_report", { experimentId: started.id }),
          ),
        );

        assert.strictEqual(ended.status, "completed");
        assert.strictEqual(conflicting.status, 409);
        assert.deepStrictEqual(
          completed.experiments.map((experiment) => experiment.id),
          [started.id],
        );
        assert.deepStrictEqual(
          bobsList.structuredContent.experiments.map((experiment) => experiment.id),
          [startedOverMcp.structuredContent.id],
        );
        assert.include(
          missing.content.map((part) => part.text).join(""),
          "ExperimentNotFoundError",
        );
      }),
    );
  });
});
