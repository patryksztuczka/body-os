import { TrainingStorageError, TrainingStore } from "@body-os/core/training";
import type { NewStrengthSessionRecord, TemplateRecord } from "@body-os/core/training";
import type { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import {
  Equipment,
  Exercise,
  ExerciseId,
  ExerciseName,
  MuscleGroup,
} from "@body-os/domain/training/exercise";
import { LoggedSet } from "@body-os/domain/training/set";
import {
  SessionExercise,
  SessionNote,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import {
  Template,
  TemplateExercise,
  TemplateId,
  TemplateName,
} from "@body-os/domain/training/template";
import { Array as Arr, DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { Statement } from "effect/sql";

const ExerciseRow = Schema.Struct({
  id: ExerciseId,
  name: ExerciseName,
  primaryMuscleGroup: MuscleGroup,
  secondaryMuscleGroups: Schema.Array(MuscleGroup),
  equipment: Schema.NullOr(Equipment),
  builtIn: Schema.Boolean,
});

const TemplateRow = Schema.Struct({
  id: TemplateId,
  name: TemplateName,
  exercises: Schema.fromJsonString(Schema.Array(TemplateExercise)),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const StrengthSessionRow = Schema.Struct({
  id: StrengthSessionId,
  day: Day,
  startedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  endedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  templateId: Schema.NullOr(TemplateId),
  note: Schema.NullOr(SessionNote),
  exercises: Schema.fromJsonString(Schema.Array(SessionExercise)),
  loggedAt: Schema.DateTimeUtcFromDate,
});

const LatestSetsRow = Schema.Struct({
  exerciseId: ExerciseId,
  strengthSessionId: StrengthSessionId,
  day: Day,
  sets: Schema.fromJsonString(Schema.Array(LoggedSet)),
});

const decodeRows = <S extends Schema.Top & { readonly DecodingServices: never }>(row: S) =>
  Schema.decodeUnknownEffect(Schema.Array(row));

const toDate = (instant: DateTime.Utc | null) =>
  instant === null ? null : DateTime.toDateUtc(instant);

export const TrainingRepository = {
  layer: Layer.effect(
    TrainingStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const storageError =
        (operation: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          effect.pipe(Effect.mapError((cause) => new TrainingStorageError({ operation, cause })));

      const exercisesWhere = (condition: Statement.Fragment) => sql`
        select "id", "name", "primaryMuscleGroup", "secondaryMuscleGroups", "equipment",
          ("userId" is null) as "builtIn"
        from "exercises"
        where ${condition}
        order by lower("name"), "id"
      `;

      const templatesWhere = (condition: Statement.Fragment) =>
        sql`
          select t."id", t."name", t."createdAt", t."updatedAt",
            coalesce((
              select json_agg(json_build_object(
                'exerciseId', te."exerciseId",
                'targetSets', te."targetSets",
                'targetRepsMin', te."targetRepsMin",
                'targetRepsMax', te."targetRepsMax",
                'targetRir', te."targetRir"::float8
              ) order by te."position")
              from "templateExercises" te
              where te."templateId" = t."id"
            ), '[]'::json)::text as "exercises"
          from "templates" t
          where ${condition}
          order by lower(t."name"), t."id"
        `.pipe(
          Effect.flatMap(decodeRows(TemplateRow)),
          Effect.map(Arr.map((row) => new Template(row))),
        );

      const setsJson = (where: Statement.Fragment) => sql`
        json_agg(json_build_object(
          'kind', st."kind",
          'load', st."load"::float8,
          'reps', st."reps",
          'rir', st."rir"::float8
        ) order by st."exercisePosition", st."setNumber") filter (where ${where})
      `;

      const strengthSessionsWhere = (condition: Statement.Fragment) =>
        sql`
          select s."id", s."day"::text as "day", s."startedAt", s."endedAt", s."templateId",
            s."note", s."loggedAt",
            coalesce((
              select json_agg(json_build_object('exerciseId', e."exerciseId", 'sets', e."sets")
                order by e."exercisePosition")
              from (
                select st."exercisePosition", st."exerciseId", ${setsJson(sql`true`)} as "sets"
                from "sets" st
                where st."strengthSessionId" = s."id"
                group by st."exercisePosition", st."exerciseId"
              ) e
            ), '[]'::json)::text as "exercises"
          from "strengthSessions" s
          where ${condition}
          order by s."day", s."loggedAt", s."id"
        `.pipe(
          Effect.flatMap(decodeRows(StrengthSessionRow)),
          Effect.map(Arr.map((row) => new StrengthSession(row))),
        );

      const insertTemplateExercises = (templateId: TemplateId, record: TemplateRecord) =>
        sql`
          insert into "templateExercises" ${sql.insert(
            record.template.exercises.map((exercise, position) => ({
              templateId,
              position,
              exerciseId: exercise.exerciseId,
              targetSets: exercise.targetSets,
              targetRepsMin: exercise.targetRepsMin,
              targetRepsMax: exercise.targetRepsMax,
              targetRir: exercise.targetRir,
            })),
          )}
        `;

      const returnedId =
        <S extends Schema.Top & { readonly DecodingServices: never }>(id: S) =>
        (statement: Statement.Statement<{ readonly id: S["Encoded"] }>) =>
          statement.pipe(
            Effect.map(Arr.map((row) => row.id)),
            Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(id))),
            Effect.map(Arr.head),
          );

      const findTemplate = (userId: UserId, id: TemplateId) =>
        templatesWhere(sql`t."id" = ${id}::uuid and t."userId" = ${userId}`).pipe(
          Effect.map(Arr.head),
        );

      return TrainingStore.of({
        listExercises: (userId) =>
          exercisesWhere(sql`"userId" = ${userId} or "userId" is null`).pipe(
            Effect.flatMap(decodeRows(ExerciseRow)),
            Effect.map(Arr.map((row) => new Exercise(row))),
            storageError("listExercises"),
          ),

        insertExercise: (record) =>
          sql`
            insert into "exercises"
              ("userId", "name", "primaryMuscleGroup", "secondaryMuscleGroups", "equipment")
            select ${record.userId}, ${record.name}, ${record.primaryMuscleGroup},
              array(select jsonb_array_elements_text(${JSON.stringify(record.secondaryMuscleGroups)}::jsonb)),
              ${record.equipment}
            where not exists (
              select 1 from "exercises"
              where "userId" is null and lower("name") = lower(${record.name})
            )
            on conflict do nothing
            returning "id", "name", "primaryMuscleGroup", "secondaryMuscleGroups", "equipment",
              false as "builtIn"
          `.pipe(
            Effect.flatMap(decodeRows(ExerciseRow)),
            Effect.map((rows) => Option.map(Arr.head(rows), (row) => new Exercise(row))),
            storageError("insertExercise"),
          ),

        listTemplates: (userId) =>
          templatesWhere(sql`t."userId" = ${userId}`).pipe(storageError("listTemplates")),

        findTemplate: (userId, id) => findTemplate(userId, id).pipe(storageError("findTemplate")),

        insertTemplate: (record) =>
          Effect.gen(function* () {
            const id = yield* returnedId(TemplateId)(sql`
              insert into "templates" ("userId", "name", "createdAt", "updatedAt")
              values (${record.userId}, ${record.template.name}, ${toDate(record.savedAt)},
                ${toDate(record.savedAt)})
              returning "id"
            `).pipe(Effect.flatMap(Effect.fromOption));

            yield* insertTemplateExercises(id, record);

            return yield* findTemplate(record.userId, id).pipe(Effect.flatMap(Effect.fromOption));
          }).pipe(sql.withTransaction, storageError("insertTemplate")),

        replaceTemplate: (id, record) =>
          Effect.gen(function* () {
            const updated = yield* returnedId(TemplateId)(sql`
              update "templates"
              set "name" = ${record.template.name}, "updatedAt" = ${toDate(record.savedAt)}
              where "id" = ${id}::uuid and "userId" = ${record.userId}
              returning "id"
            `);

            if (Option.isNone(updated)) {
              return Option.none<Template>();
            }

            yield* sql`delete from "templateExercises" where "templateId" = ${id}::uuid`;
            yield* insertTemplateExercises(id, record);

            return yield* findTemplate(record.userId, id);
          }).pipe(sql.withTransaction, storageError("replaceTemplate")),

        removeTemplate: (userId, id) =>
          returnedId(TemplateId)(sql`
            delete from "templates" where "id" = ${id}::uuid and "userId" = ${userId}
            returning "id"
          `).pipe(Effect.map(Option.isSome), storageError("removeTemplate")),

        insertStrengthSession: (record: NewStrengthSessionRecord) =>
          Effect.gen(function* () {
            const id = yield* returnedId(StrengthSessionId)(sql`
              insert into "strengthSessions"
                ("userId", "day", "startedAt", "endedAt", "templateId", "note", "loggedAt")
              values (${record.userId}, ${record.day}::date, ${toDate(record.startedAt)},
                ${toDate(record.endedAt)}, ${record.templateId}::uuid, ${record.note},
                ${toDate(record.loggedAt)})
              returning "id"
            `).pipe(Effect.flatMap(Effect.fromOption));

            yield* sql`
              insert into "sets" ${sql.insert(
                record.exercises.flatMap(({ exerciseId, sets }, exercisePosition) =>
                  sets.map((set, index) => ({
                    strengthSessionId: id,
                    exercisePosition,
                    setNumber: index + 1,
                    exerciseId,
                    kind: set.kind,
                    load: set.load,
                    reps: set.reps,
                    rir: set.rir,
                  })),
                ),
              )}
            `;

            return yield* strengthSessionsWhere(sql`s."id" = ${id}::uuid`).pipe(
              Effect.map(Arr.head),
              Effect.flatMap(Effect.fromOption),
            );
          }).pipe(sql.withTransaction, storageError("insertStrengthSession")),

        listStrengthSessions: (userId, from, to) =>
          strengthSessionsWhere(
            sql`s."userId" = ${userId} and s."day" between ${from}::date and ${to}::date`,
          ).pipe(storageError("listStrengthSessions")),

        findLatestSets: (userId, exerciseIds) =>
          sql`
            with "latest" as (
              select distinct on (st."exerciseId") st."exerciseId", s."id" as "strengthSessionId",
                s."day"
              from "sets" st
              join "strengthSessions" s on s."id" = st."strengthSessionId"
              where s."userId" = ${userId} and st."exerciseId" = any(${exerciseIds}::uuid[])
              order by st."exerciseId", s."day" desc, s."loggedAt" desc, s."id" desc
            )
            select l."exerciseId", l."strengthSessionId", l."day"::text as "day",
              (
                select ${setsJson(sql`true`)}
                from "sets" st
                where st."strengthSessionId" = l."strengthSessionId"
                  and st."exerciseId" = l."exerciseId"
              )::text as "sets"
            from "latest" l
          `.pipe(Effect.flatMap(decodeRows(LatestSetsRow)), storageError("findLatestSets")),
      });
    }),
  ),
};
