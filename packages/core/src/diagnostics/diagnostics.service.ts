import { CHECK_IN_RANGE_MAX_DAYS } from "@body-os/domain/context/check-in";
import type { CheckIn } from "@body-os/domain/context/check-in";
import {
  BASELINE_WINDOW_DAYS,
  MINIMUM_SAMPLE,
  NightlyRecomputeSummary,
  RecomputeSummary,
} from "@body-os/domain/diagnostics/diagnostics";
import type {
  Baseline,
  BaselineSignal,
  DailyAssessment,
} from "@body-os/domain/diagnostics/diagnostics";
import {
  DailyAssessmentNotFoundError,
  DiagnosticsPeriodTooLongError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import type { DiagnosticsPeriodInvalidError } from "@body-os/domain/diagnostics/diagnostics.errors";
import {
  TAG_CORRELATION_DEFAULT_DAYS,
  TAG_CORRELATION_MAX_DAYS,
  TAG_CORRELATION_SIGNALS,
  TagCorrelationReport,
} from "@body-os/domain/diagnostics/tag-correlation";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { CheckInsService } from "../context/index.ts";
import type { CheckInStorageError } from "../context/index.ts";
import { TelemetryStore } from "../telemetry/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";
import {
  daysBetween,
  enumeratePeriod,
  shiftDay,
  utcDayFromDateTime,
  validatePeriod,
} from "./day-math.ts";
import type { DiagnosticsStorageError } from "./diagnostics.errors.ts";
import { DiagnosticsStore } from "./diagnostics.store.ts";
import { evaluateDailyDiagnostics } from "./rules.ts";
import { computeTagCorrelations } from "./tag-correlations.ts";

const NIGHTLY_JOB_NAME = "diagnostics-nightly";

const NIGHTLY_STALENESS_HOURS = 1;

const NIGHTLY_USER_CONCURRENCY = 4;

export interface RecomputedDay {
  readonly baselines: ReadonlyArray<Baseline>;
  readonly assessment: DailyAssessment;
}

export interface TagCorrelationPeriod {
  readonly from?: Day | undefined;
  readonly to?: Day | undefined;
}

export interface DiagnosticsServiceApi {
  readonly recomputeDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<
    RecomputedDay,
    DiagnosticsStorageError | TelemetryStorageError | CheckInStorageError
  >;
  readonly recomputePeriod: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<
    RecomputeSummary,
    | DiagnosticsStorageError
    | DiagnosticsPeriodInvalidError
    | TelemetryStorageError
    | CheckInStorageError
  >;
  readonly runNightlyRecompute: (
    day: Day,
  ) => Effect.Effect<NightlyRecomputeSummary, DiagnosticsStorageError>;
  readonly getDailyAssessment: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<DailyAssessment, DailyAssessmentNotFoundError | DiagnosticsStorageError>;
  readonly listDailyAssessments: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<
    ReadonlyArray<DailyAssessment>,
    DiagnosticsPeriodInvalidError | DiagnosticsStorageError
  >;
  readonly listBaselinesForDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<ReadonlyArray<Baseline>, DiagnosticsStorageError>;
  readonly listBaselinesForSignal: (
    userId: UserId,
    signal: BaselineSignal,
    from: Day,
    to: Day,
  ) => Effect.Effect<
    ReadonlyArray<Baseline>,
    DiagnosticsPeriodInvalidError | DiagnosticsStorageError
  >;
  readonly getTagCorrelations: (
    userId: UserId,
    period: TagCorrelationPeriod,
  ) => Effect.Effect<
    TagCorrelationReport,
    | DiagnosticsPeriodInvalidError
    | DiagnosticsPeriodTooLongError
    | TelemetryStorageError
    | CheckInStorageError
  >;
}

export class DiagnosticsService extends Context.Service<
  DiagnosticsService,
  DiagnosticsServiceApi
>()("body-os/core/diagnostics/DiagnosticsService", {
  make: Effect.gen(function* () {
    const store = yield* DiagnosticsStore;
    const telemetryStore = yield* TelemetryStore;
    const checkIns = yield* CheckInsService;

    const listCheckInsInChunks = (
      userId: UserId,
      from: Day,
      to: Day,
    ): Effect.Effect<ReadonlyArray<CheckIn>, CheckInStorageError> =>
      Effect.gen(function* () {
        const collected: Array<CheckIn> = [];
        let cursor = from;

        while (cursor <= to) {
          const maxEnd = shiftDay(cursor, CHECK_IN_RANGE_MAX_DAYS - 1);
          const chunkEnd = maxEnd < to ? maxEnd : to;

          const entries = yield* checkIns
            .list(userId, cursor, chunkEnd)
            .pipe(Effect.catchTag("DayRangeInvalidError", (error) => Effect.die(error)));

          for (const entry of entries) {
            collected.push(entry);
          }

          cursor = shiftDay(chunkEnd, 1);
        }

        return collected;
      });

    const recomputeDay = Effect.fn("DiagnosticsService.recomputeDay")(function* (
      userId: UserId,
      day: Day,
    ) {
      const lookbackFrom = shiftDay(day, -BASELINE_WINDOW_DAYS);
      const checkInFrom = shiftDay(day, -1);

      const telemetryHistory = yield* telemetryStore.listDailyTelemetry(userId, {
        from: lookbackFrom,
        to: day,
      });

      const activities = yield* telemetryStore.listActivities(userId, {
        from: day,
        to: day,
      });

      const checkInEntries = yield* listCheckInsInChunks(userId, checkInFrom, day);
      const computedAt = yield* DateTime.now;

      const evaluated = evaluateDailyDiagnostics({
        userId,
        day,
        telemetryHistory,
        activities,
        checkIns: checkInEntries,
        computedAt,
      });

      const persistedBaselines = yield* store.upsertBaselines(evaluated.baselines);
      const persistedAssessment = yield* store.upsertDailyAssessment(evaluated.assessment);

      return {
        baselines: persistedBaselines,
        assessment: persistedAssessment,
      };
    });

    const recomputePeriod = Effect.fn("DiagnosticsService.recomputePeriod")(function* (
      userId: UserId,
      from: Day,
      to: Day,
    ) {
      const period = yield* Effect.fromResult(validatePeriod(from, to));
      const lookbackFrom = shiftDay(period.from, -BASELINE_WINDOW_DAYS);
      const checkInFrom = shiftDay(period.from, -1);

      const telemetryHistory = yield* telemetryStore.listDailyTelemetry(userId, {
        from: lookbackFrom,
        to: period.to,
      });

      const activities = yield* telemetryStore.listActivities(userId, {
        from: period.from,
        to: period.to,
      });

      const checkInEntries = yield* listCheckInsInChunks(userId, checkInFrom, period.to);
      const computedAt = yield* DateTime.now;

      const days = enumeratePeriod(period);
      let computedBaselines = 0;

      for (const day of days) {
        const evaluated = evaluateDailyDiagnostics({
          userId,
          day,
          telemetryHistory,
          activities,
          checkIns: checkInEntries,
          computedAt,
        });

        const persistedBaselines = yield* store.upsertBaselines(evaluated.baselines);
        yield* store.upsertDailyAssessment(evaluated.assessment);
        computedBaselines += persistedBaselines.length;
      }

      return new RecomputeSummary({
        userId,
        from: period.from,
        to: period.to,
        computedDays: days.length,
        computedBaselines,
        computedAt,
      });
    });

    const runNightlyRecompute = Effect.fn("DiagnosticsService.runNightlyRecompute")(function* (
      day: Day,
    ) {
      const startedAt = yield* DateTime.now;
      const staleBefore = DateTime.subtract(startedAt, { hours: NIGHTLY_STALENESS_HOURS });
      const jobKey = `${NIGHTLY_JOB_NAME}/${day}`;

      const claimed = yield* store.claimJobRun(jobKey, startedAt, staleBefore);

      if (!claimed) {
        yield* Effect.logInfo("diagnostics nightly recompute skipped", { day, jobKey });

        return new NightlyRecomputeSummary({
          day,
          skipped: true,
          processedUsers: 0,
          failedUsers: 0,
          computedAt: startedAt,
        });
      }

      const activeUsers = yield* store
        .listActiveUserIds(shiftDay(day, -BASELINE_WINDOW_DAYS))
        .pipe(
          Effect.tapError((error) =>
            DateTime.now.pipe(
              Effect.flatMap((failedAt) =>
                store.failJobRun(jobKey, failedAt, error.operation).pipe(Effect.ignore),
              ),
            ),
          ),
        );

      let processedUsers = 0;
      let failedUsers = 0;

      yield* Effect.forEach(
        activeUsers,
        (userId) =>
          recomputeDay(userId, day).pipe(
            Effect.tap(() =>
              Effect.sync(() => {
                processedUsers += 1;
              }),
            ),
            Effect.catch((error) =>
              Effect.logError("diagnostics nightly user recompute failed", {
                day,
                userId,
                errorTag: error._tag,
              }).pipe(
                Effect.tap(() =>
                  Effect.sync(() => {
                    failedUsers += 1;
                  }),
                ),
              ),
            ),
          ),
        { concurrency: NIGHTLY_USER_CONCURRENCY, discard: true },
      );

      const finishedAt = yield* DateTime.now;
      yield* store.completeJobRun(jobKey, finishedAt, processedUsers);

      yield* Effect.logInfo("diagnostics nightly recompute completed", {
        day,
        processedUsers,
        failedUsers,
      });

      return new NightlyRecomputeSummary({
        day,
        skipped: false,
        processedUsers,
        failedUsers,
        computedAt: finishedAt,
      });
    });

    const getDailyAssessment = Effect.fn("DiagnosticsService.getDailyAssessment")(function* (
      userId: UserId,
      day: Day,
    ) {
      const found = yield* store.findDailyAssessment(userId, day);

      if (Option.isNone(found)) {
        return yield* new DailyAssessmentNotFoundError({ day });
      }

      return found.value;
    });

    const listDailyAssessments = Effect.fn("DiagnosticsService.listDailyAssessments")(function* (
      userId: UserId,
      from: Day,
      to: Day,
    ) {
      const period = yield* Effect.fromResult(validatePeriod(from, to));

      return yield* store.listDailyAssessments(userId, period.from, period.to);
    });

    const listBaselinesForDay = Effect.fn("DiagnosticsService.listBaselinesForDay")(function* (
      userId: UserId,
      day: Day,
    ) {
      return yield* store.listBaselinesForDay(userId, day);
    });

    const listBaselinesForSignal = Effect.fn("DiagnosticsService.listBaselinesForSignal")(
      function* (userId: UserId, signal: BaselineSignal, from: Day, to: Day) {
        const period = yield* Effect.fromResult(validatePeriod(from, to));

        return yield* store.listBaselinesForSignal(userId, signal, period.from, period.to);
      },
    );

    const getTagCorrelations = Effect.fn("DiagnosticsService.getTagCorrelations")(function* (
      userId: UserId,
      requested: TagCorrelationPeriod,
    ) {
      const to = requested.to ?? utcDayFromDateTime(yield* DateTime.now);
      const from = requested.from ?? shiftDay(to, -(TAG_CORRELATION_DEFAULT_DAYS - 1));
      const period = yield* Effect.fromResult(validatePeriod(from, to));

      if (daysBetween(period.from, period.to) + 1 > TAG_CORRELATION_MAX_DAYS) {
        return yield* new DiagnosticsPeriodTooLongError({
          from: period.from,
          to: period.to,
          maximumDays: TAG_CORRELATION_MAX_DAYS,
        });
      }

      const checkInEntries = yield* listCheckInsInChunks(userId, period.from, period.to);

      const telemetry = yield* telemetryStore.listDailyTelemetry(userId, {
        from: period.from,
        to: shiftDay(period.to, 1),
      });

      return new TagCorrelationReport({
        from: period.from,
        to: period.to,
        minimumRequired: MINIMUM_SAMPLE,
        signals: TAG_CORRELATION_SIGNALS,
        correlations: computeTagCorrelations({ checkIns: checkInEntries, telemetry }),
      });
    });

    return {
      getTagCorrelations,
      recomputeDay,
      recomputePeriod,
      runNightlyRecompute,
      getDailyAssessment,
      listDailyAssessments,
      listBaselinesForDay,
      listBaselinesForSignal,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
