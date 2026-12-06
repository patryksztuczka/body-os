import {
  Baseline,
  BaselineId,
  DailyAssessment,
  DailyAssessmentId,
} from "@body-os/domain/diagnostics/diagnostics";
import { DailyAssessmentNotFoundError } from "@body-os/domain/diagnostics/diagnostics.errors";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { CheckInsService } from "../context/index.ts";
import { TelemetryStorageError, TelemetryStore } from "../telemetry/index.ts";
import type { BaselineRecord } from "./baseline.ts";
import { DiagnosticsService } from "./diagnostics.service.ts";
import { DiagnosticsStore } from "./diagnostics.store.ts";
import type { DiagnosticsStoreApi } from "./diagnostics.store.ts";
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

const withMocks = (overrides: {
  readonly diagnosticsStore?: Partial<DiagnosticsStoreApi>;
  readonly listDailyTelemetry?: (userId: UserId) => Effect.Effect<[], TelemetryStorageError>;
}) =>
  DiagnosticsService.layer.pipe(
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
