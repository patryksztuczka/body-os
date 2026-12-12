import { addDays, enumerateDays, TelemetryProvider } from "@body-os/core/telemetry";
import type { ProviderDailyTelemetry } from "@body-os/core/telemetry";
import { Tag } from "@body-os/domain/context/check-in";
import { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import {
  Experiment,
  ExperimentAdherence,
  ExperimentReport,
} from "@body-os/domain/diagnostics/experiment";
import { PeriodDiagnosis } from "@body-os/domain/diagnostics/period-diagnosis";
import { TagCorrelationReport } from "@body-os/domain/diagnostics/tag-correlation";
import { Day } from "@body-os/domain/telemetry/telemetry";
import { Exercise } from "@body-os/domain/training/exercise";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Struct } from "effect";

import { layerSeededPostgres, serveApp } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, ProgramResult, read, send, ToolError, ToolResult } from "../testing/mcp.ts";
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

const FEVER_DAY = "2026-09-15";

const CROSS_CUTTING_DROP_DAYS: ReadonlySet<string> = new Set([
  "2026-03-11",
  "2026-03-12",
  "2026-03-13",
]);

const CROSS_CUTTING_NEAT_DAY = "2026-03-13";

const providerDay = (day: Day): ProviderDailyTelemetry => {
  const inCrossCuttingRange = day >= "2026-01-01" && day <= "2026-03-20";
  const inDrop = CROSS_CUTTING_DROP_DAYS.has(day);

  return {
    day,
    payloadHash: `hash-${day}`,
    coreMetrics: {
      hrvAverage: inDrop
        ? 52
        : inCrossCuttingRange
          ? 66
          : day >= "2026-06-02" && day <= "2026-06-15"
            ? 70
            : 60,
      hrvSamples: [],
      restingHeartRate: inDrop || day === FEVER_DAY ? 56 : 50,
      firstHalfNightHeartRate: inDrop ? 58 : 52,
      allDayStress: 25,
      nightStress: inDrop || TAGGED_DAYS.has(addDays(day, -1)) ? 22 : 14,
      firstHalfNightStress: inDrop ? 23 : 16,
      sleepDurationSeconds: 27_000,
      sleepOnsetAt: null,
      wakeAt: null,
      skinTemperatureDeviationCelsius: day === FEVER_DAY ? 0.8 : 0,
      respirationRate: 14,
      steps: day === CROSS_CUTTING_NEAT_DAY ? 7_500 : inCrossCuttingRange ? 10_000 : 9_000,
      trainingLoad: inCrossCuttingRange ? 25 : null,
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
      activeKilocalories: null,
      moderateIntensityMinutes: null,
      vigorousIntensityMinutes: null,
      highStressSeconds: null,
      sleepAwakeCount: null,
    },
  };
};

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

const OpenApiPaths = Schema.Struct({
  paths: Schema.Record(Schema.String, Schema.Struct({ get: Schema.optional(Schema.Unknown) })),
});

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

    it.effect("answers the Daily Cockpit over HttpApi and MCP with the Day's data", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* sync(handler, "2026-07-10", "2026-08-09");
        yield* sync(handler, "2026-08-10", "2026-09-09");
        yield* sync(handler, "2026-09-10", "2026-09-15");

        const started = yield* json(
          Experiment,
          yield* send(
            handler,
            request("session=alice", "POST", "/diagnostics/experiments", {
              intervention: "spacer po kolacji",
              hypothesis: "Niższe tętno spoczynkowe",
              startDay: "2026-09-10",
              endDay: "2026-09-23",
              targetSignals: ["resting_heart_rate"],
            }),
          ),
        );

        yield* send(
          handler,
          request(
            "session=alice",
            "PUT",
            `/diagnostics/experiments/${started.id}/adherence/${FEVER_DAY}`,
            { adhered: true },
          ),
        );

        yield* send(
          handler,
          request("session=alice", "PUT", `/context/check-ins/${FEVER_DAY}`, {
            tags: ["sauna"],
            energy: 2,
          }),
        );

        const overHttp = yield* json(
          DailyCockpit,
          yield* send(
            handler,
            request("session=alice", "GET", `/diagnostics/cockpit?day=${FEVER_DAY}`),
          ),
        );

        const { result } = yield* read(
          ToolResult(DailyCockpit),
          yield* send(handler, callTool(ALICE, "body_os.get_daily_cockpit", { day: FEVER_DAY })),
        );

        const { result: forBob } = yield* read(
          ToolResult(DailyCockpit),
          yield* send(handler, callTool(BOB, "body_os.get_daily_cockpit", { day: FEVER_DAY })),
        );

        const [, , restingHeartRate] = overHttp.facts;
        const [experimentDay] = overHttp.experiments;

        assert.strictEqual(overHttp.day, FEVER_DAY);
        assert.strictEqual(overHttp.overallSeverity, "alert");
        assert.strictEqual(overHttp.headline, "Wczesny sygnał infekcji lub stanu zapalnego");
        assert.strictEqual(overHttp.findings[0]?.ruleId, "health_early_infection");
        assert.strictEqual(restingHeartRate?.value, 56);
        assert.strictEqual(restingHeartRate?.baselineMean, 50);
        assert.strictEqual(restingHeartRate?.direction, "higher");
        assert.isTrue(overHttp.checkIn.logged);
        assert.strictEqual(overHttp.checkIn.checkIn?.energy, 2);
        assert.strictEqual(experimentDay?.experiment.id, started.id);
        assert.strictEqual(experimentDay?.dayOfExperiment, 6);
        assert.strictEqual(experimentDay?.plannedDays, 14);
        assert.isTrue(experimentDay?.adherence?.adhered);
        assert.deepStrictEqual(
          overHttp.dayStrip.map((day) => [String(day.day), day.completeness, day.severity]),
          [
            ["2026-09-09", 0.86, "ok"],
            ["2026-09-10", 0.86, "ok"],
            ["2026-09-11", 0.86, "ok"],
            ["2026-09-12", 0.86, "ok"],
            ["2026-09-13", 0.86, "ok"],
            ["2026-09-14", 0.86, "ok"],
            [FEVER_DAY, 1, "alert"],
          ],
        );
        assert.isFalse(result.isError ?? false);
        assert.deepStrictEqual(
          Struct.omit(result.structuredContent, ["computedAt"]),
          Struct.omit(overHttp, ["computedAt"]),
        );
        assert.strictEqual(forBob.structuredContent.headline, "Brak danych z zegarka");
        assert.isTrue(forBob.structuredContent.facts.every((fact) => fact.value === null));
        assert.deepStrictEqual(forBob.structuredContent.experiments, []);
      }),
    );

    it.effect("diagnoses a Period over HttpApi, MCP and code mode in one call", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const overHttp = yield* json(
          PeriodDiagnosis,
          yield* send(
            handler,
            request(
              "session=alice",
              "GET",
              "/diagnostics/period-diagnosis?from=2026-09-02&to=2026-09-15",
            ),
          ),
        );

        const { result } = yield* read(
          ToolResult(PeriodDiagnosis),
          yield* send(
            handler,
            callTool(ALICE, "body_os.diagnose_period", { from: "2026-09-02", to: "2026-09-15" }),
          ),
        );

        const { result: program } = yield* read(
          ToolResult(ProgramResult),
          yield* send(
            handler,
            callTool(ALICE, "execute", {
              code: 'const d = await tools["body_os.diagnose_period"]({ from: "2026-09-02", to: "2026-09-15" }); return [d.overallSeverity, ...d.findings.map((f) => f.ruleId), ...d.experiments.map((r) => r.experiment.intervention)];',
            }),
          ),
        );

        const tooLong = yield* send(
          handler,
          request(
            "session=alice",
            "GET",
            "/diagnostics/period-diagnosis?from=2025-09-01&to=2026-09-15",
          ),
        );

        const { result: reversed } = yield* read(
          ToolError,
          yield* send(
            handler,
            callTool(ALICE, "body_os.diagnose_period", { from: "2026-09-15", to: "2026-09-02" }),
          ),
        );

        const restingHeartRate = overHttp.trends.find(
          (trend) => trend.signal === "resting_heart_rate",
        );

        assert.strictEqual(overHttp.days, 14);
        assert.strictEqual(overHttp.telemetryDays, 14);
        assert.strictEqual(overHttp.overallSeverity, "alert");
        assert.deepStrictEqual(
          overHttp.findings.map((finding) => [String(finding.ruleId), finding.days.map(String)]),
          [["health_early_infection", [FEVER_DAY]]],
        );
        assert.strictEqual(restingHeartRate?.baselineMean, 50);
        assert.strictEqual(restingHeartRate?.latestValue, 56);
        assert.strictEqual(restingHeartRate?.sampleCount, 14);
        assert.deepStrictEqual(overHttp.pillarsNotAssessed, []);
        assert.deepStrictEqual(
          overHttp.pillars.map((pillar) => pillar.pillar),
          ["health", "well_being", "training", "body_composition"],
        );
        assert.strictEqual(overHttp.context.checkInDays, 1);
        assert.deepStrictEqual(overHttp.context.topTags, [{ tag: Tag.make("sauna"), days: 1 }]);
        assert.deepStrictEqual(overHttp.tagCorrelations.collecting, [
          { tag: Tag.make("sauna"), nWith: 0, nWithout: 0 },
        ]);
        assert.deepStrictEqual(
          overHttp.experiments.map((report) => report.experiment.intervention),
          ["spacer po kolacji"],
        );
        assert.deepStrictEqual(
          Struct.omit(result.structuredContent, ["computedAt"]),
          Struct.omit(overHttp, ["computedAt"]),
        );
        assert.deepStrictEqual(program.structuredContent.result, [
          "alert",
          "health_early_infection",
          "spacer po kolacji",
        ]);
        assert.deepStrictEqual(program.structuredContent.toolCalls, ["body_os.diagnose_period"]);
        assert.strictEqual(tooLong.status, 400);
        assert.include(
          reversed.content.map((part) => part.text).join(""),
          "DiagnosticsPeriodInvalidError",
        );
      }),
    );

    it.effect(
      "returns cross-cutting Training and Body Composition findings with source numbers over HttpApi and MCP",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          assert.strictEqual((yield* sync(handler, "2026-01-10", "2026-02-09")).status, 200);
          assert.strictEqual((yield* sync(handler, "2026-02-10", "2026-03-09")).status, 200);
          assert.strictEqual((yield* sync(handler, "2026-03-10", "2026-03-13")).status, 200);

          const createdExercise = yield* json(
            Exercise,
            yield* send(
              handler,
              request("session=alice", "POST", "/training/exercises", {
                name: "Przysiad bułgarski",
                primaryMuscleGroup: "quadriceps",
                secondaryMuscleGroups: ["glutes"],
                equipment: "dumbbell",
              }),
            ),
          );

          for (const sessionDay of ["2026-02-26", "2026-03-05", "2026-03-12"]) {
            const sessionResponse = yield* send(
              handler,
              request("session=alice", "POST", "/training/strength-sessions", {
                day: sessionDay,
                exercises: [
                  {
                    exerciseId: createdExercise.id,
                    sets: [{ kind: "working", load: 100, reps: 5, rir: 1.5 }],
                  },
                ],
              }),
            );

            assert.strictEqual(sessionResponse.status, 201);
          }

          const weighIns = enumerateDays({
            from: Day.make("2026-02-20"),
            to: Day.make("2026-03-13"),
          }).map((day, index) => ({
            takenAt: `${day}T07:00:00.000Z`,
            weightKg: Number((84 - index * 0.065).toFixed(2)),
            source: "apple-health",
          }));

          const bodyResponse = yield* send(
            handler,
            request("session=alice", "POST", "/body/measurements", {
              weighIns,
              circumferences: [
                { day: "2026-03-05", site: "waist", centimetres: 86 },
                { day: "2026-03-12", site: "waist", centimetres: 85 },
              ],
            }),
          );

          assert.strictEqual(bodyResponse.status, 200);

          const cockpitHttp = yield* json(
            DailyCockpit,
            yield* send(
              handler,
              request("session=alice", "GET", "/diagnostics/cockpit?day=2026-03-13"),
            ),
          );

          const { result: cockpitMcp } = yield* read(
            ToolResult(DailyCockpit),
            yield* send(
              handler,
              callTool(ALICE, "body_os.get_daily_cockpit", { day: "2026-03-13" }),
            ),
          );

          const periodHttp = yield* json(
            PeriodDiagnosis,
            yield* send(
              handler,
              request(
                "session=alice",
                "GET",
                "/diagnostics/period-diagnosis?from=2026-03-01&to=2026-03-13",
              ),
            ),
          );

          const { result: periodMcp } = yield* read(
            ToolResult(PeriodDiagnosis),
            yield* send(
              handler,
              callTool(ALICE, "body_os.diagnose_period", {
                from: "2026-03-01",
                to: "2026-03-13",
              }),
            ),
          );

          assert.deepStrictEqual(cockpitHttp.pillarsNotAssessed, []);
          assert.deepStrictEqual(
            cockpitHttp.pillars.map((pillar) => pillar.pillar),
            ["health", "well_being", "training", "body_composition"],
          );

          const recoveryDrop = cockpitHttp.findings.find(
            (finding) => finding.ruleId === "training_sustained_recovery_drop",
          );

          const strengthPlateau = cockpitHttp.findings.find(
            (finding) => finding.ruleId === "training_strength_plateau",
          );

          const neatCompensation = cockpitHttp.findings.find(
            (finding) => finding.ruleId === "body_composition_neat_compensation",
          );

          const textbookCut = cockpitHttp.findings.find(
            (finding) => finding.ruleId === "body_composition_textbook_cut",
          );

          assert.isDefined(recoveryDrop);
          assert.include(
            recoveryDrop.recommendation ?? "",
            "Utrzymaj ciężar, zrób o 25 do 30% mniej serii roboczych",
          );
          assert.strictEqual(
            recoveryDrop.evidence.find((item) => item.signal === "recovery_drop_streak")?.value,
            3,
          );

          assert.isDefined(strengthPlateau);
          assert.strictEqual(
            strengthPlateau.evidence.filter((item) => item.signal === "e1rm").length,
            3,
          );
          assert.strictEqual(
            strengthPlateau.evidence.filter((item) => item.signal === "rir").length,
            3,
          );

          assert.isDefined(neatCompensation);
          assert.strictEqual(
            neatCompensation.evidence.find((item) => item.signal === "neat_drop_percent")?.value,
            25,
          );
          assert.strictEqual(
            neatCompensation.evidence.find((item) => item.signal === "steps")?.value,
            7_500,
          );

          assert.isDefined(textbookCut);
          assert.strictEqual(textbookCut.severity, "ok");
          assert.strictEqual(
            textbookCut.evidence.find((item) => item.signal === "waist_circumference")?.delta,
            -1,
          );

          assert.deepStrictEqual(
            Struct.omit(cockpitMcp.structuredContent, ["computedAt"]),
            Struct.omit(cockpitHttp, ["computedAt"]),
          );

          assert.deepStrictEqual(periodHttp.pillarsNotAssessed, []);
          assert.isDefined(
            periodHttp.findings.find(
              (finding) => finding.ruleId === "training_sustained_recovery_drop",
            ),
          );
          assert.isDefined(
            periodHttp.findings.find((finding) => finding.ruleId === "training_strength_plateau"),
          );
          assert.isDefined(
            periodHttp.findings.find(
              (finding) => finding.ruleId === "body_composition_neat_compensation",
            ),
          );
          assert.isDefined(
            periodHttp.findings.find(
              (finding) => finding.ruleId === "body_composition_textbook_cut",
            ),
          );
          assert.strictEqual(periodHttp.body.weighInCount, 13);
          assert.strictEqual(periodHttp.body.waistMeasurementCount, 2);
          assert.strictEqual(periodHttp.body.latestWaistCm, 85);
          assert.strictEqual(periodHttp.body.waistDeltaCm, -1);
          assert.strictEqual(periodHttp.training.strengthSessionCount, 2);
          assert.strictEqual(periodHttp.training.workingSetCount, 2);
          assert.strictEqual(periodHttp.training.exercises[0]?.exerciseName, "Przysiad bułgarski");
          assert.strictEqual(periodHttp.training.exercises[0]?.e1rmDelta, 0);
          assert.strictEqual(periodHttp.training.exercises[0]?.averageRir, 1.5);
          assert.deepStrictEqual(
            Struct.omit(periodMcp.structuredContent, ["computedAt"]),
            Struct.omit(periodHttp, ["computedAt"]),
          );
        }),
    );

    it.effect("lists both answers in the OpenAPI document", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const document = yield* json(
          OpenApiPaths,
          yield* send(handler, new Request("http://localhost/api/openapi.json")),
        );

        assert.isDefined(document.paths["/api/diagnostics/cockpit"]?.get);
        assert.isDefined(document.paths["/api/diagnostics/period-diagnosis"]?.get);
      }),
    );
  });
});
