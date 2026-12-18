import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
} from "@body-os/domain/body/body-and-labs";
import {
  Baseline,
  BaselineId,
  DailyAssessment,
  DailyAssessmentId,
} from "@body-os/domain/diagnostics/diagnostics";
import { DailyAssessmentNotFoundError } from "@body-os/domain/diagnostics/diagnostics.errors";
import {
  Experiment,
  ExperimentId,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { BodyService } from "../body/index.ts";
import { CheckInsService } from "../context/index.ts";
import { FoodDaysService } from "../nutrition/index.ts";
import { TelemetryStorageError, TelemetryStore } from "../telemetry/index.ts";
import { TrainingService } from "../training/index.ts";
import { AdherenceService } from "./adherence.service.ts";
import type { BaselineRecord } from "./baseline.ts";
import { DiagnosticsService } from "./diagnostics.service.ts";
import { DiagnosticsStore } from "./diagnostics.store.ts";
import type { DiagnosticsStoreApi } from "./diagnostics.store.ts";
import { ExperimentStore } from "./experiment.store.ts";
import type { DailyAssessmentRecord } from "./rules.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const targetDay = Day.make("2026-12-06");

const toBaseline = (record: BaselineRecord): Baseline =>
  new Baseline({
    id: BaselineId.make("44444444-4444-4444-8444-444444444444"),
    ...record,
  });

const toAssessment = (record: DailyAssessmentRecord): DailyAssessment =>
  new DailyAssessment({
    id: DailyAssessmentId.make("55555555-5555-4555-8555-555555555555"),
    ...record,
  });

const emptyBodyAndLabs = new BodyAndLabs({
  bodyProfile: Option.none(),
  weight: new WeightSummary({
    weightTrend: [],
    trendKg: Option.none(),
    weeklyChangeKg: Option.none(),
    supersededWeighIns: [],
  }),
  circumferences: new CircumferenceSummary({
    latest: [],
    history: [],
    whtr: Option.none(),
    usNavyEstimatePercent: Option.none(),
  }),
  labPanels: [],
});

const withMocks = (overrides: {
  readonly diagnosticsStore?: Partial<DiagnosticsStoreApi>;
  readonly listDailyTelemetry?: (userId: UserId) => Effect.Effect<[], TelemetryStorageError>;
}) =>
  DiagnosticsService.layer.pipe(
    Layer.provide(AdherenceService.layer),
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(DiagnosticsStore)({
          upsertBaselines: (records) => Effect.succeed(records.map(toBaseline)),
          upsertDailyAssessment: (record) => Effect.succeed(toAssessment(record)),
          ...overrides.diagnosticsStore,
        }),
        Layer.mock(TelemetryStore)({
          listDailyTelemetry: overrides.listDailyTelemetry ?? (() => Effect.succeed([])),
          listActivities: () => Effect.succeed([]),
        }),
        Layer.mock(CheckInsService)({
          list: () => Effect.succeed([]),
        }),
        Layer.mock(ExperimentStore)({}),
        Layer.mock(BodyService)({
          getBodyAndLabs: () => Effect.succeed(emptyBodyAndLabs),
        }),
        Layer.mock(TrainingService)({
          listExercises: () => Effect.succeed([]),
          listStrengthSessions: () => Effect.succeed([]),
        }),
        Layer.mock(FoodDaysService)({
          list: () => Effect.succeed([]),
        }),
      ),
    ),
  );

describe("DiagnosticsService", () => {
  it.effect("stamps recomputed baselines and assessments with the current clock time", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T03:15:00.000Z"));
      const service = yield* DiagnosticsService;

      const result = yield* service.recomputeDay(alice, targetDay);

      assert.strictEqual(result.baselines.length, 12);
      assert.strictEqual(
        DateTime.formatIso(result.assessment.computedAt),
        "2026-12-06T03:15:00.000Z",
      );
    }).pipe(Effect.provide(withMocks({}))),
  );

  it.effect(
    "fails with DiagnosticsPeriodInvalidError when recomputePeriod ends before it starts",
    () =>
      Effect.gen(function* () {
        const service = yield* DiagnosticsService;

        const error = yield* Effect.flip(
          service.recomputePeriod(alice, Day.make("2026-12-10"), Day.make("2026-12-05")),
        );

        assert.strictEqual(error._tag, "DiagnosticsPeriodInvalidError");
      }).pipe(Effect.provide(withMocks({}))),
  );

  it.effect("fails with DailyAssessmentNotFoundError when no assessment exists for the day", () =>
    Effect.gen(function* () {
      const service = yield* DiagnosticsService;

      const error = yield* Effect.flip(service.getDailyAssessment(alice, targetDay));

      assert.deepStrictEqual(error, new DailyAssessmentNotFoundError({ day: targetDay }));
    }).pipe(
      Effect.provide(
        withMocks({
          diagnosticsStore: {
            findDailyAssessment: () => Effect.succeedNone,
          },
        }),
      ),
    ),
  );

  it.effect("skips nightly recompute when the idempotency key is already claimed", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T03:00:00.000Z"));
      const service = yield* DiagnosticsService;

      const summary = yield* service.runNightlyRecompute(targetDay);

      assert.isTrue(summary.skipped);
      assert.strictEqual(summary.processedUsers, 0);
      assert.strictEqual(summary.failedUsers, 0);
    }).pipe(
      Effect.provide(
        withMocks({
          diagnosticsStore: {
            claimJobRun: () => Effect.succeed(false),
          },
        }),
      ),
    ),
  );

  it.effect(
    "continues processing remaining users when one user fails during nightly recompute",
    () => {
      let completedCount = -1;

      return Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-12-06T03:00:00.000Z"));

        const service = yield* DiagnosticsService;
        const summary = yield* service.runNightlyRecompute(targetDay);

        assert.isFalse(summary.skipped);
        assert.strictEqual(summary.processedUsers, 1);
        assert.strictEqual(summary.failedUsers, 1);
        assert.strictEqual(completedCount, 1);
      }).pipe(
        Effect.provide(
          withMocks({
            diagnosticsStore: {
              claimJobRun: () => Effect.succeed(true),
              listActiveUserIds: () => Effect.succeed([alice, bob]),
              completeJobRun: (_key, _at, processedUsers) =>
                Effect.sync(() => {
                  completedCount = processedUsers;
                }),
            },
            listDailyTelemetry: (userId) =>
              userId === bob
                ? Effect.fail(
                    new TelemetryStorageError({ operation: "listDailyTelemetry", cause: "boom" }),
                  )
                : Effect.succeed([]),
          }),
        ),
      );
    },
  );
});

const withRecordedRanges = (telemetryRanges: Array<DayRange>, checkInRanges: Array<DayRange>) =>
  DiagnosticsService.layer.pipe(
    Layer.provide(AdherenceService.layer),
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(DiagnosticsStore)({}),
        Layer.mock(TelemetryStore)({
          listDailyTelemetry: (_userId, range) =>
            Effect.sync(() => telemetryRanges.push(range)).pipe(Effect.as([])),
        }),
        Layer.mock(CheckInsService)({
          list: (_userId, from, to) =>
            Effect.sync(() => checkInRanges.push({ from, to })).pipe(Effect.as([])),
        }),
        Layer.mock(ExperimentStore)({}),
        Layer.mock(BodyService)({}),
        Layer.mock(TrainingService)({}),
        Layer.mock(FoodDaysService)({}),
      ),
    ),
  );

describe("DiagnosticsService.getTagCorrelations", () => {
  it.effect("defaults to the 90 Days that end today and reads the Night after the last one", () => {
    const telemetryRanges: Array<DayRange> = [];
    const checkInRanges: Array<DayRange> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T10:00:00.000Z"));
      const service = yield* DiagnosticsService;

      const report = yield* service.getTagCorrelations(alice, {});

      assert.strictEqual(report.from, "2026-09-08");
      assert.strictEqual(report.to, "2026-12-06");
      assert.strictEqual(report.minimumRequired, 7);
      assert.deepStrictEqual(report.correlations, []);
      assert.deepStrictEqual(checkInRanges, [{ from: "2026-09-08", to: "2026-12-06" }]);
      assert.deepStrictEqual(telemetryRanges, [{ from: "2026-09-08", to: "2026-12-07" }]);
    }).pipe(Effect.provide(withRecordedRanges(telemetryRanges, checkInRanges)));
  });

  it.effect("refuses a range that ends before it starts or spans more than 366 Days", () =>
    Effect.gen(function* () {
      const service = yield* DiagnosticsService;

      const reversed = yield* Effect.flip(
        service.getTagCorrelations(alice, {
          from: Day.make("2026-12-06"),
          to: Day.make("2026-12-01"),
        }),
      );

      const tooLong = yield* Effect.flip(
        service.getTagCorrelations(alice, {
          from: Day.make("2025-12-05"),
          to: Day.make("2026-12-06"),
        }),
      );

      const longest = yield* service.getTagCorrelations(alice, {
        from: Day.make("2025-12-06"),
        to: Day.make("2026-12-06"),
      });

      assert.strictEqual(reversed._tag, "DiagnosticsPeriodInvalidError");
      assert.strictEqual(tooLong._tag, "DiagnosticsPeriodTooLongError");
      assert.strictEqual(longest.from, "2025-12-06");
    }).pipe(Effect.provide(withRecordedRanges([], []))),
  );
});

const withAnswerRanges = (reads: Array<string>, experiments: ReadonlyArray<Experiment>) =>
  DiagnosticsService.layer.pipe(
    Layer.provide(AdherenceService.layer),
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(DiagnosticsStore)({}),
        Layer.mock(TelemetryStore)({
          listDailyTelemetry: (_userId, range) =>
            Effect.sync(() => reads.push(`telemetry ${range.from} ${range.to}`)).pipe(
              Effect.as([]),
            ),
          listActivities: (_userId, range) =>
            Effect.sync(() => reads.push(`activities ${range.from} ${range.to}`)).pipe(
              Effect.as([]),
            ),
        }),
        Layer.mock(CheckInsService)({
          list: (_userId, from, to) =>
            Effect.sync(() => reads.push(`check-ins ${from} ${to}`)).pipe(Effect.as([])),
        }),
        Layer.mock(ExperimentStore)({
          list: (_userId, status) =>
            Effect.succeed(
              Option.isSome(status)
                ? experiments.filter((experiment) => experiment.status === status.value)
                : experiments,
            ),
          listAdherence: (_userId, id) =>
            Effect.sync(() => reads.push(`adherence ${id}`)).pipe(Effect.as([])),
        }),
        Layer.mock(BodyService)({
          getBodyAndLabs: (_userId, since) =>
            Effect.sync(() => reads.push(`body ${Option.getOrElse(since, () => "default")}`)).pipe(
              Effect.as(emptyBodyAndLabs),
            ),
        }),
        Layer.mock(TrainingService)({
          listExercises: () => Effect.succeed([]),
          listStrengthSessions: (_userId, from, to) =>
            Effect.sync(() => reads.push(`training ${from} ${to}`)).pipe(Effect.as([])),
        }),
        Layer.mock(FoodDaysService)({
          list: (_userId, from, to) =>
            Effect.sync(() => reads.push(`food days ${from} ${to}`)).pipe(Effect.as([])),
        }),
      ),
    ),
  );

const experimentOn = (id: string, startDay: string, endDay: string) =>
  new Experiment({
    id: ExperimentId.make(id),
    intervention: Intervention.make("bez ekranów po 22:00"),
    hypothesis: Hypothesis.make("HRV wzrośnie"),
    startDay: Day.make(startDay),
    endDay: Day.make(endDay),
    targetSignals: ["hrv"],
    status: "active",
    notes: null,
    createdAt: DateTime.makeUnsafe("2026-11-01T08:00:00.000Z"),
    updatedAt: DateTime.makeUnsafe("2026-11-01T08:00:00.000Z"),
  });

const running = experimentOn("66666666-6666-4666-8666-666666666666", "2026-12-01", "2026-12-14");

const finished = experimentOn("77777777-7777-4777-8777-777777777777", "2026-10-01", "2026-10-20");

describe("DiagnosticsService.getDailyCockpit", () => {
  it.effect("defaults to today and reads the 7-Day strip with its 60-Day Baselines", () => {
    const reads: Array<string> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T07:00:00.000Z"));
      const service = yield* DiagnosticsService;

      const cockpit = yield* service.getDailyCockpit(alice, {});

      assert.strictEqual(cockpit.day, "2026-12-06");
      assert.strictEqual(cockpit.dayStrip[0]?.day, "2026-11-30");
      assert.deepStrictEqual(
        cockpit.experiments.map((entry) => entry.experiment.id),
        [running.id],
      );
      assert.deepStrictEqual(reads, [
        "telemetry 2026-10-01 2026-12-06",
        "activities 2026-11-29 2026-12-06",
        "check-ins 2026-11-29 2026-12-06",
        "body 2026-09-01",
        "training 2026-09-07 2026-12-06",
        "food days 2026-11-02 2026-12-06",
        `adherence ${running.id}`,
      ]);
    }).pipe(Effect.provide(withAnswerRanges(reads, [running, finished])));
  });
});

describe("DiagnosticsService.diagnosePeriod", () => {
  it.effect("defaults to the 14 Days that end today and reads each overlapping Experiment", () => {
    const reads: Array<string> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T07:00:00.000Z"));
      const service = yield* DiagnosticsService;

      const diagnosis = yield* service.diagnosePeriod(alice, {});

      assert.strictEqual(diagnosis.from, "2026-11-23");
      assert.strictEqual(diagnosis.to, "2026-12-06");
      assert.strictEqual(diagnosis.days, 14);
      assert.deepStrictEqual(
        diagnosis.experiments.map((report) => report.experiment.id),
        [running.id],
      );
      assert.deepStrictEqual(reads, [
        `adherence ${running.id}`,
        "telemetry 2026-09-24 2026-12-15",
        "activities 2026-11-22 2026-12-06",
        "check-ins 2026-11-22 2026-12-06",
        "body 2026-08-25",
        "training 2026-08-31 2026-12-06",
        "food days 2026-10-26 2026-12-06",
      ]);
    }).pipe(Effect.provide(withAnswerRanges(reads, [running, finished])));
  });

  it.effect("refuses a Period that ends before it starts or spans more than 366 Days", () =>
    Effect.gen(function* () {
      const service = yield* DiagnosticsService;

      const reversed = yield* Effect.flip(
        service.diagnosePeriod(alice, { from: Day.make("2026-12-06"), to: Day.make("2026-12-01") }),
      );

      const tooLong = yield* Effect.flip(
        service.diagnosePeriod(alice, { from: Day.make("2025-12-05"), to: Day.make("2026-12-06") }),
      );

      assert.strictEqual(reversed._tag, "DiagnosticsPeriodInvalidError");
      assert.strictEqual(tooLong._tag, "DiagnosticsPeriodTooLongError");
    }).pipe(Effect.provide(withAnswerRanges([], []))),
  );
});
