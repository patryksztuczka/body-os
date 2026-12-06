import { DiagnosticsStorageError, ExperimentStore } from "@body-os/core/diagnostics";
import type { AdherenceRecord, ExperimentRecord } from "@body-os/core/diagnostics";
import { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import {
  AdherenceNote,
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  ExperimentNotes,
  ExperimentStatus,
  FoodIntervention,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const ExperimentRow = Schema.Struct({
  id: ExperimentId,
  intervention: Intervention,
  hypothesis: Hypothesis,
  startDay: Day,
  endDay: Day,
  targetSignals: Schema.Array(BaselineSignal),
  foodIntervention: Schema.NullOr(FoodIntervention),
  status: ExperimentStatus,
  notes: Schema.NullOr(ExperimentNotes),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const AdherenceRow = Schema.Struct({
  experimentId: ExperimentId,
  day: Day,
  adhered: Schema.Boolean,
  note: Schema.NullOr(AdherenceNote),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const InsertExperimentRequest = Schema.Struct({
  userId: UserId,
  intervention: Intervention,
  hypothesis: Hypothesis,
  startDay: Day,
  endDay: Day,
  targetSignals: Schema.Array(BaselineSignal),
  foodIntervention: Schema.NullOr(FoodIntervention),
  notes: Schema.NullOr(ExperimentNotes),
  createdAt: Schema.DateTimeUtcFromDate,
});

const ExperimentKey = Schema.Struct({
  userId: UserId,
  id: ExperimentId,
});

const ListExperimentsRequest = Schema.Struct({
  userId: UserId,
  status: Schema.NullOr(ExperimentStatus),
});

const UpdateStatusRequest = Schema.Struct({
  userId: UserId,
  id: ExperimentId,
  status: ExperimentStatus,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const SaveAdherenceRequest = Schema.Struct({
  experimentId: ExperimentId,
  day: Day,
  adhered: Schema.Boolean,
  note: Schema.NullOr(AdherenceNote),
  loggedAt: Schema.DateTimeUtcFromDate,
});

const toExperiment = (row: typeof ExperimentRow.Type): Experiment => new Experiment(row);

const toAdherence = (row: typeof AdherenceRow.Type): ExperimentAdherence =>
  new ExperimentAdherence(row);

const mapStorageError =
  (operation: string) =>
  (cause: unknown): DiagnosticsStorageError =>
    new DiagnosticsStorageError({ operation, cause });

export const ExperimentRepository = {
  layer: Layer.effect(
    ExperimentStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const experimentColumns = sql.literal(`
        "id",
        "intervention",
        "hypothesis",
        to_char("start_day", 'YYYY-MM-DD') as "startDay",
        to_char("end_day", 'YYYY-MM-DD') as "endDay",
        "target_signals" as "targetSignals",
        "food_intervention" as "foodIntervention",
        "status",
        "notes",
        "created_at" as "createdAt",
        "updated_at" as "updatedAt"
      `);

      const adherenceColumns = sql.literal(`
        "experiment_id" as "experimentId",
        to_char("day", 'YYYY-MM-DD') as "day",
        "adhered",
        "note",
        "created_at" as "createdAt",
        "updated_at" as "updatedAt"
      `);

      const insertExperiment = SqlSchema.findOne({
        Request: InsertExperimentRequest,
        Result: ExperimentRow,
        execute: (record) => sql`
          insert into "diagnostics_experiments" (
            "user_id",
            "intervention",
            "hypothesis",
            "start_day",
            "end_day",
            "target_signals",
            "food_intervention",
            "status",
            "notes",
            "created_at",
            "updated_at"
          )
          values (
            ${record.userId},
            ${record.intervention},
            ${record.hypothesis},
            ${record.startDay}::date,
            ${record.endDay}::date,
            ${record.targetSignals}::text[],
            ${record.foodIntervention},
            'active',
            ${record.notes},
            ${record.createdAt},
            ${record.createdAt}
          )
          returning ${experimentColumns}
        `,
      });

      const selectExperiment = SqlSchema.findOneOption({
        Request: ExperimentKey,
        Result: ExperimentRow,
        execute: ({ userId, id }) => sql`
          select ${experimentColumns}
          from "diagnostics_experiments"
          where "user_id" = ${userId} and "id" = ${id}
        `,
      });

      const selectExperiments = SqlSchema.findAll({
        Request: ListExperimentsRequest,
        Result: ExperimentRow,
        execute: ({ userId, status }) => sql`
          select ${experimentColumns}
          from "diagnostics_experiments"
          where "user_id" = ${userId}
            and (${status}::text is null or "status" = ${status}::text)
          order by "start_day" desc, "created_at" desc
        `,
      });

      const updateExperimentStatus = SqlSchema.findOneOption({
        Request: UpdateStatusRequest,
        Result: ExperimentRow,
        execute: ({ userId, id, status, updatedAt }) => sql`
          update "diagnostics_experiments"
          set "status" = ${status}, "updated_at" = ${updatedAt}
          where "user_id" = ${userId} and "id" = ${id}
          returning ${experimentColumns}
        `,
      });

      const upsertAdherence = SqlSchema.findOne({
        Request: SaveAdherenceRequest,
        Result: AdherenceRow,
        execute: (record) => sql`
          insert into "diagnostics_experiment_adherence_days" (
            "experiment_id",
            "day",
            "adhered",
            "note",
            "created_at",
            "updated_at"
          )
          values (
            ${record.experimentId},
            ${record.day}::date,
            ${record.adhered},
            ${record.note},
            ${record.loggedAt},
            ${record.loggedAt}
          )
          on conflict ("experiment_id", "day") do update set
            "adhered" = excluded."adhered",
            "note" = excluded."note",
            "updated_at" = excluded."updated_at"
          returning ${adherenceColumns}
        `,
      });

      const selectAdherence = SqlSchema.findAll({
        Request: ExperimentKey,
        Result: AdherenceRow,
        execute: ({ userId, id }) => sql`
          select ${adherenceColumns}
          from "diagnostics_experiment_adherence_days"
          where "experiment_id" = (
            select "id" from "diagnostics_experiments"
            where "user_id" = ${userId} and "id" = ${id}
          )
          order by "day"
        `,
      });

      return ExperimentStore.of({
        insert: (record: ExperimentRecord) =>
          insertExperiment(record).pipe(
            Effect.map(toExperiment),
            Effect.mapError(mapStorageError("insertExperiment")),
          ),

        find: (userId, id) =>
          selectExperiment({ userId, id }).pipe(
            Effect.map(Option.map(toExperiment)),
            Effect.mapError(mapStorageError("findExperiment")),
          ),

        list: (userId, status) =>
          selectExperiments({ userId, status: Option.getOrNull(status) }).pipe(
            Effect.map((rows) => rows.map(toExperiment)),
            Effect.mapError(mapStorageError("listExperiments")),
          ),

        updateStatus: (userId, id, status, updatedAt) =>
          updateExperimentStatus({ userId, id, status, updatedAt }).pipe(
            Effect.map(Option.map(toExperiment)),
            Effect.mapError(mapStorageError("updateExperimentStatus")),
          ),

        saveAdherence: (record: AdherenceRecord) =>
          upsertAdherence(record).pipe(
            Effect.map(toAdherence),
            Effect.mapError(mapStorageError("saveAdherence")),
          ),

        listAdherence: (userId, id) =>
          selectAdherence({ userId, id }).pipe(
            Effect.map((rows) => rows.map(toAdherence)),
            Effect.mapError(mapStorageError("listAdherence")),
          ),
      });
    }),
  ),
};
