import { DiagnosticsStorageError, DiagnosticsStore } from "@body-os/core/diagnostics";
import type { BaselineRecord, DailyAssessmentRecord } from "@body-os/core/diagnostics";
import {
  Baseline,
  BaselineId,
  BaselineSignal,
  BaselineStatus,
  DailyAssessment,
  DailyAssessmentId,
  EvidenceItem,
  Finding,
  PillarAssessment,
  Severity,
  SignalUnit,
} from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const PillarStatusesSchema = Schema.Array(PillarAssessment);

const FindingsSchema = Schema.Array(Finding);

const EvidenceSchema = Schema.Array(EvidenceItem);

const encodePillarStatuses = Schema.encodeEffect(Schema.fromJsonString(PillarStatusesSchema));

const encodeFindings = Schema.encodeEffect(Schema.fromJsonString(FindingsSchema));

const encodeEvidence = Schema.encodeEffect(Schema.fromJsonString(EvidenceSchema));

const BaselineRow = Schema.Struct({
  id: BaselineId,
  userId: UserId,
  day: Day,
  signal: BaselineSignal,
  windowDays: Schema.Int,
  minimumSample: Schema.Int,
  sampleCount: Schema.Int,
  status: BaselineStatus,
  mean: Schema.NullOr(Schema.Finite),
  standardDeviation: Schema.NullOr(Schema.Finite),
  ewma: Schema.NullOr(Schema.Finite),
  unit: SignalUnit,
  computedAt: Schema.DateTimeUtcFromDate,
});

const DailyAssessmentRow = Schema.Struct({
  id: DailyAssessmentId,
  userId: UserId,
  day: Day,
  overallSeverity: Severity,
  verdict: Schema.NonEmptyString,
  pillarStatuses: PillarStatusesSchema,
  findings: FindingsSchema,
  evidence: EvidenceSchema,
  insufficientSignals: Schema.Array(BaselineSignal),
  computedAt: Schema.DateTimeUtcFromDate,
});

const UpsertBaselineRequest = Schema.Struct({
  userId: UserId,
  day: Day,
  signal: BaselineSignal,
  windowDays: Schema.Int,
  minimumSample: Schema.Int,
  sampleCount: Schema.Int,
  status: BaselineStatus,
  mean: Schema.NullOr(Schema.Finite),
  standardDeviation: Schema.NullOr(Schema.Finite),
  ewma: Schema.NullOr(Schema.Finite),
  unit: SignalUnit,
  computedAt: Schema.DateTimeUtcFromDate,
});

const UpsertDailyAssessmentRequest = Schema.Struct({
  userId: UserId,
  day: Day,
  overallSeverity: Severity,
  verdict: Schema.NonEmptyString,
  pillarStatusesJson: Schema.String,
  findingsJson: Schema.String,
  evidenceJson: Schema.String,
  insufficientSignals: Schema.Array(BaselineSignal),
  computedAt: Schema.DateTimeUtcFromDate,
});

const UserDayKey = Schema.Struct({
  userId: UserId,
  day: Day,
});

const UserPeriodKey = Schema.Struct({
  userId: UserId,
  from: Day,
  to: Day,
});

const UserSignalPeriodKey = Schema.Struct({
  userId: UserId,
  signal: BaselineSignal,
  from: Day,
  to: Day,
});

const UserIdRow = Schema.Struct({
  userId: UserId,
});

const ClaimJobRunRequest = Schema.Struct({
  jobKey: Schema.NonEmptyString,
  startedAt: Schema.DateTimeUtcFromDate,
  staleBefore: Schema.DateTimeUtcFromDate,
});

const JobKeyRow = Schema.Struct({
  jobKey: Schema.NonEmptyString,
});

const CompleteJobRunRequest = Schema.Struct({
  jobKey: Schema.NonEmptyString,
  finishedAt: Schema.DateTimeUtcFromDate,
  processedUsers: Schema.Int,
});

const FailJobRunRequest = Schema.Struct({
  jobKey: Schema.NonEmptyString,
  finishedAt: Schema.DateTimeUtcFromDate,
  errorMessage: Schema.String,
});

const toBaseline = (row: typeof BaselineRow.Type): Baseline => new Baseline(row);

const toDailyAssessment = (row: typeof DailyAssessmentRow.Type): DailyAssessment =>
  new DailyAssessment(row);

const mapStorageError =
  (operation: string) =>
  (cause: unknown): DiagnosticsStorageError =>
    new DiagnosticsStorageError({ operation, cause });

export const DiagnosticsRepository = {
  layer: Layer.effect(
    DiagnosticsStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const baselineColumns = sql.literal(`
        "id",
        "user_id" as "userId",
        to_char("day", 'YYYY-MM-DD') as "day",
        "signal",
        "window_days" as "windowDays",
        "minimum_sample" as "minimumSample",
        "sample_count" as "sampleCount",
        "status",
        "mean",
        "standard_deviation" as "standardDeviation",
        "ewma",
        "unit",
        "computed_at" as "computedAt"
      `);

      const assessmentColumns = sql.literal(`
        "id",
        "user_id" as "userId",
        to_char("day", 'YYYY-MM-DD') as "day",
        "overall_severity" as "overallSeverity",
        "verdict",
        "pillar_statuses" as "pillarStatuses",
        "findings",
        "evidence",
        "insufficient_signals" as "insufficientSignals",
        "computed_at" as "computedAt"
      `);

      const upsertOneBaseline = SqlSchema.findOne({
        Request: UpsertBaselineRequest,
        Result: BaselineRow,
        execute: (record) => sql`
          insert into "diagnostics_baselines" (
            "user_id",
            "day",
            "signal",
            "window_days",
            "minimum_sample",
            "sample_count",
            "status",
            "mean",
            "standard_deviation",
            "ewma",
            "unit",
            "computed_at"
          )
          values (
            ${record.userId},
            ${record.day}::date,
            ${record.signal},
            ${record.windowDays},
            ${record.minimumSample},
            ${record.sampleCount},
            ${record.status},
            ${record.mean},
            ${record.standardDeviation},
            ${record.ewma},
            ${record.unit},
            ${record.computedAt}
          )
          on conflict ("user_id", "day", "signal") do update set
            "window_days" = excluded."window_days",
            "minimum_sample" = excluded."minimum_sample",
            "sample_count" = excluded."sample_count",
            "status" = excluded."status",
            "mean" = excluded."mean",
            "standard_deviation" = excluded."standard_deviation",
            "ewma" = excluded."ewma",
            "unit" = excluded."unit",
            "computed_at" = excluded."computed_at"
          returning ${baselineColumns}
        `,
      });

      const upsertOneAssessment = SqlSchema.findOne({
        Request: UpsertDailyAssessmentRequest,
        Result: DailyAssessmentRow,
        execute: (record) => sql`
          insert into "diagnostics_daily_assessments" (
            "user_id",
            "day",
            "overall_severity",
            "verdict",
            "pillar_statuses",
            "findings",
            "evidence",
            "insufficient_signals",
            "computed_at"
          )
          values (
            ${record.userId},
            ${record.day}::date,
            ${record.overallSeverity},
            ${record.verdict},
            ${record.pillarStatusesJson}::jsonb,
            ${record.findingsJson}::jsonb,
            ${record.evidenceJson}::jsonb,
            ${record.insufficientSignals}::text[],
            ${record.computedAt}
          )
          on conflict ("user_id", "day") do update set
            "overall_severity" = excluded."overall_severity",
            "verdict" = excluded."verdict",
            "pillar_statuses" = excluded."pillar_statuses",
            "findings" = excluded."findings",
            "evidence" = excluded."evidence",
            "insufficient_signals" = excluded."insufficient_signals",
            "computed_at" = excluded."computed_at"
          returning ${assessmentColumns}
        `,
      });

      const selectBaselinesForDay = SqlSchema.findAll({
        Request: UserDayKey,
        Result: BaselineRow,
        execute: ({ userId, day }) => sql`
          select ${baselineColumns}
          from "diagnostics_baselines"
          where "user_id" = ${userId} and "day" = ${day}::date
          order by "signal"
        `,
      });

      const selectBaselinesForSignal = SqlSchema.findAll({
        Request: UserSignalPeriodKey,
        Result: BaselineRow,
        execute: ({ userId, signal, from, to }) => sql`
          select ${baselineColumns}
          from "diagnostics_baselines"
          where "user_id" = ${userId}
            and "signal" = ${signal}
            and "day" between ${from}::date and ${to}::date
          order by "day"
        `,
      });

      const selectDailyAssessment = SqlSchema.findOneOption({
        Request: UserDayKey,
        Result: DailyAssessmentRow,
        execute: ({ userId, day }) => sql`
          select ${assessmentColumns}
          from "diagnostics_daily_assessments"
          where "user_id" = ${userId} and "day" = ${day}::date
        `,
      });

      const selectDailyAssessments = SqlSchema.findAll({
        Request: UserPeriodKey,
        Result: DailyAssessmentRow,
        execute: ({ userId, from, to }) => sql`
          select ${assessmentColumns}
          from "diagnostics_daily_assessments"
          where "user_id" = ${userId}
            and "day" between ${from}::date and ${to}::date
          order by "day"
        `,
      });

      const selectActiveUserIds = SqlSchema.findAll({
        Request: Day,
        Result: UserIdRow,
        execute: (sinceDay) => sql`
          select distinct "user_id" as "userId"
          from (
            select "user_id" from "telemetry_daily_records" where "day" >= ${sinceDay}::date
            union
            select "userId" as "user_id" from "checkIns" where "day" >= ${sinceDay}::date
          ) as "active_users"
          order by "userId"
        `,
      });

      const claimJob = SqlSchema.findOneOption({
        Request: ClaimJobRunRequest,
        Result: JobKeyRow,
        execute: ({ jobKey, startedAt, staleBefore }) => sql`
          insert into "diagnostics_job_runs" (
            "job_key",
            "status",
            "started_at",
            "finished_at",
            "processed_users",
            "error_message"
          )
          values (${jobKey}, 'running', ${startedAt}, null, 0, null)
          on conflict ("job_key") do update set
            "status" = 'running',
            "started_at" = excluded."started_at",
            "finished_at" = null,
            "processed_users" = 0,
            "error_message" = null
          where "diagnostics_job_runs"."status" = 'failed'
             or (
               "diagnostics_job_runs"."status" = 'running'
               and "diagnostics_job_runs"."started_at" < ${staleBefore}
             )
          returning "job_key" as "jobKey"
        `,
      });

      const markJobCompleted = SqlSchema.void({
        Request: CompleteJobRunRequest,
        execute: ({ jobKey, finishedAt, processedUsers }) => sql`
          update "diagnostics_job_runs"
          set
            "status" = 'completed',
            "finished_at" = ${finishedAt},
            "processed_users" = ${processedUsers},
            "error_message" = null
          where "job_key" = ${jobKey}
        `,
      });

      const markJobFailed = SqlSchema.void({
        Request: FailJobRunRequest,
        execute: ({ jobKey, finishedAt, errorMessage }) => sql`
          update "diagnostics_job_runs"
          set
            "status" = 'failed',
            "finished_at" = ${finishedAt},
            "error_message" = ${errorMessage}
          where "job_key" = ${jobKey}
        `,
      });

      return DiagnosticsStore.of({
        upsertBaselines: (records: ReadonlyArray<BaselineRecord>) =>
          Effect.forEach(
            records,
            (record) => upsertOneBaseline(record).pipe(Effect.map(toBaseline)),
            {
              concurrency: 1,
            },
          ).pipe(Effect.mapError(mapStorageError("upsertBaselines"))),

        upsertDailyAssessment: (record: DailyAssessmentRecord) =>
          Effect.gen(function* () {
            const pillarStatusesJson = yield* encodePillarStatuses(record.pillarStatuses);
            const findingsJson = yield* encodeFindings(record.findings);
            const evidenceJson = yield* encodeEvidence(record.evidence);

            const row = yield* upsertOneAssessment({
              userId: record.userId,
              day: record.day,
              overallSeverity: record.overallSeverity,
              verdict: record.verdict,
              pillarStatusesJson,
              findingsJson,
              evidenceJson,
              insufficientSignals: record.insufficientSignals,
              computedAt: record.computedAt,
            });

            return toDailyAssessment(row);
          }).pipe(Effect.mapError(mapStorageError("upsertDailyAssessment"))),

        listBaselinesForDay: (userId, day) =>
          selectBaselinesForDay({ userId, day }).pipe(
            Effect.map((rows) => rows.map(toBaseline)),
            Effect.mapError(mapStorageError("listBaselinesForDay")),
          ),

        listBaselinesForSignal: (userId, signal, from, to) =>
          selectBaselinesForSignal({ userId, signal, from, to }).pipe(
            Effect.map((rows) => rows.map(toBaseline)),
            Effect.mapError(mapStorageError("listBaselinesForSignal")),
          ),

        findDailyAssessment: (userId, day) =>
          selectDailyAssessment({ userId, day }).pipe(
            Effect.map(Option.map(toDailyAssessment)),
            Effect.mapError(mapStorageError("findDailyAssessment")),
          ),

        listDailyAssessments: (userId, from, to) =>
          selectDailyAssessments({ userId, from, to }).pipe(
            Effect.map((rows) => rows.map(toDailyAssessment)),
            Effect.mapError(mapStorageError("listDailyAssessments")),
          ),

        listActiveUserIds: (sinceDay) =>
          selectActiveUserIds(sinceDay).pipe(
            Effect.map((rows) => rows.map((row) => row.userId)),
            Effect.mapError(mapStorageError("listActiveUserIds")),
          ),

        claimJobRun: (jobKey, startedAt, staleBefore) =>
          claimJob({ jobKey, startedAt, staleBefore }).pipe(
            Effect.map(Option.isSome),
            Effect.mapError(mapStorageError("claimJobRun")),
          ),

        completeJobRun: (jobKey, finishedAt, processedUsers) =>
          markJobCompleted({ jobKey, finishedAt, processedUsers }).pipe(
            Effect.mapError(mapStorageError("completeJobRun")),
          ),

        failJobRun: (jobKey, finishedAt, errorMessage) =>
          markJobFailed({ jobKey, finishedAt, errorMessage }).pipe(
            Effect.mapError(mapStorageError("failJobRun")),
          ),
      });
    }),
  ),
};
