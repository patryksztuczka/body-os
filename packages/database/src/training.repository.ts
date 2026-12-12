import { TrainingStorageError, TrainingStore } from "@body-os/core/training";
import type {
  ConfirmedDraft,
  PlannedWorkoutTarget,
  StoredPlannedWorkout,
} from "@body-os/core/training";
import type { UserId } from "@body-os/domain/identity/user";
import { ActivityId, Day } from "@body-os/domain/telemetry/telemetry";
import { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { ExerciseFilter } from "@body-os/domain/training/exercise";
import { PlannedWorkout, PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import { LoggedSet } from "@body-os/domain/training/set";
import {
  DraftReview,
  SessionExercise,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import { TrainingSyncSettings } from "@body-os/domain/training/sync-settings";
import {
  Template,
  TemplateExercise,
  TemplateId,
  TemplateName,
} from "@body-os/domain/training/template";
import { ExerciseWatchAlias, ExerciseWatchAliasId } from "@body-os/domain/training/watch-alias";
import type { NewExerciseWatchAlias } from "@body-os/domain/training/watch-alias";
import { Array as Arr, DateTime, Effect, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { Statement } from "effect/sql";

import { ESCAPED_CHARACTER } from "./product-search.ts";

const ExerciseRow = Schema.Struct({
  ...Exercise.fields,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
});

const WatchAliasRow = Schema.Struct({
  ...ExerciseWatchAlias.fields,
  createdAt: Schema.DateTimeUtcFromDate,
});

const SyncSettingsRow = Schema.Struct({
  ...TrainingSyncSettings.fields,
  updatedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
});

const PushLeaseRow = Schema.Struct({ pushLockedUntil: Schema.DateTimeUtcFromDate });

const PlannedWorkoutRow = Schema.Struct({
  ...PlannedWorkout.fields,
  exercises: Schema.fromJsonString(Schema.Array(TemplateExercise)),
  syncedPayloadHash: Schema.NullOr(Schema.String),
  lastSyncedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const SessionLinkRow = Schema.Struct({
  day: Day,
  confirmed: Schema.Boolean,
  plannedWorkoutId: Schema.NullOr(PlannedWorkoutId),
  exerciseIds: Schema.Array(ExerciseId),
});

const TemplateRow = Schema.Struct({
  id: TemplateId,
  name: TemplateName,
  exercises: Schema.fromJsonString(Schema.Array(TemplateExercise)),
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const StrengthSessionRow = Schema.Struct({
  ...StrengthSession.fields,
  startedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  endedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  exercises: Schema.fromJsonString(Schema.Array(SessionExercise)),
  draftReview: Schema.NullOr(Schema.fromJsonString(DraftReview)),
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

const isFiltered = (filter: ExerciseFilter) =>
  Object.values(filter).some((value) => value !== undefined && value !== false);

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

      const byName = sql`lower(e."name"), e."id"`;

      const exercisesWhere = (
        userId: UserId,
        condition: Statement.Fragment,
        arrangement: Statement.Fragment = sql`order by ${byName}`,
      ) =>
        sql`
          select e."id", e."name", e."primaryMuscleGroup", e."secondaryMuscleGroups",
            e."equipment", (e."userId" is null) as "builtIn", e."englishName",
            e."garminCategory", e."garminExerciseName", e."popular",
            (f."exerciseId" is not null) as "favourite",
            lu."lastUsedAt"
          from "exercises" e
          left join "exerciseFavourites" f on f."exerciseId" = e."id" and f."userId" = ${userId}
          left join (
            select st."exerciseId",
              max(coalesce(s."endedAt", s."startedAt", s."loggedAt")) as "lastUsedAt"
            from "sets" st
            join "strengthSessions" s on s."id" = st."strengthSessionId"
            where s."userId" = ${userId} and s."status" = 'confirmed'
            group by st."exerciseId"
          ) lu on lu."exerciseId" = e."id"
          where (e."userId" = ${userId} or e."userId" is null) and ${condition}
          ${arrangement}
        `.pipe(
          Effect.flatMap(decodeRows(ExerciseRow)),
          Effect.map(Arr.map((row) => new Exercise(row))),
        );

      const matchesFilter = (filter: ExerciseFilter) =>
        sql.and([
          sql`true`,
          ...(filter.query === undefined
            ? []
            : [
                sql`e."searchText" ilike all (array(
                  select '%' || regexp_replace("catalogSearchText"("word"), '([^[:alnum:]])', ${ESCAPED_CHARACTER}, 'g') || '%'
                  from unnest(${filter.query.split(/\s+/)}::text[]) as "word"
                ))`,
              ]),
          ...(filter.muscleGroup === undefined
            ? []
            : [sql`e."primaryMuscleGroup" = ${filter.muscleGroup}`]),
          ...(filter.equipment === undefined ? [] : [sql`e."equipment" = ${filter.equipment}`]),
          ...(filter.popularOnly === true ? [sql`e."popular"`] : []),
          ...(filter.favouritesOnly === true ? [sql`f."exerciseId" is not null`] : []),
        ]);

      const findExercise = (userId: UserId, id: ExerciseId) =>
        exercisesWhere(userId, sql`e."id" = ${id}::uuid`).pipe(Effect.map(Arr.head));

      const targetsJson = (from: Statement.Fragment) => sql`
        coalesce((
          select json_agg(json_build_object(
            'exerciseId', te."exerciseId",
            'targetSets', te."targetSets",
            'targetRepsMin', te."targetRepsMin",
            'targetRepsMax', te."targetRepsMax",
            'targetRir', te."targetRir"::float8,
            'restSeconds', te."restSeconds",
            'warmUpSets', te."warmUpSets",
            'targetLoadKg', te."targetLoadKg"::float8,
            'loadMode', te."loadMode"
          ) order by te."position")
          from ${from}
        ), '[]'::json)::text
      `;

      const templatesWhere = (condition: Statement.Fragment) =>
        sql`
          select t."id", t."name", t."createdAt", t."updatedAt",
            ${targetsJson(sql`"templateExercises" te where te."templateId" = t."id"`)} as "exercises"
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
            s."note", s."loggedAt", s."status", s."source", s."titleSnapshot",
            s."telemetryActivityId", s."plannedWorkoutId", s."perceivedExertion",
            s."draftReview"::text as "draftReview",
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

      const insertTemplateExercises = (
        templateId: TemplateId,
        exercises: ReadonlyArray<TemplateExercise>,
      ) =>
        sql`
          insert into "templateExercises" ${sql.insert(
            exercises.map((exercise, position) => ({
              templateId,
              position,
              exerciseId: exercise.exerciseId,
              targetSets: exercise.targetSets,
              targetRepsMin: exercise.targetRepsMin,
              targetRepsMax: exercise.targetRepsMax,
              targetRir: exercise.targetRir,
              restSeconds: exercise.restSeconds,
              warmUpSets: exercise.warmUpSets,
              targetLoadKg: exercise.targetLoadKg,
              loadMode: exercise.loadMode,
            })),
          )}
        `;

      const returnedIds =
        <S extends Schema.Top & { readonly DecodingServices: never }>(id: S) =>
        (statement: Statement.Statement<{ readonly id: S["Encoded"] }>) =>
          statement.pipe(
            Effect.map(Arr.map((row) => row.id)),
            Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(id))),
          );

      const returnedId =
        <S extends Schema.Top & { readonly DecodingServices: never }>(id: S) =>
        (statement: Statement.Statement<{ readonly id: S["Encoded"] }>) =>
          returnedIds(id)(statement).pipe(Effect.map(Arr.head));

      const findTemplate = (userId: UserId, id: TemplateId) =>
        templatesWhere(sql`t."id" = ${id}::uuid and t."userId" = ${userId}`).pipe(
          Effect.map(Arr.head),
        );

      const plannedWorkoutsWhere = (condition: Statement.Fragment) =>
        sql`
          select p."id", p."day"::text as "day", p."title", p."templateId", p."recurrenceGroupId",
            p."recurrencePattern", p."recurrenceUntil"::text as "recurrenceUntil", p."status",
            p."adjustedForRecovery", p."note", p."garminWorkoutId", p."garminScheduleId",
            p."syncedPayloadHash", p."syncStatus", p."syncError", p."lastSyncedAt",
            p."createdAt", p."updatedAt",
            ${targetsJson(
              sql`"plannedWorkoutExercises" te where te."plannedWorkoutId" = p."id"`,
            )} as "exercises"
          from "plannedWorkouts" p
          where ${condition}
          order by p."day", p."createdAt", p."id"
        `.pipe(Effect.flatMap(decodeRows(PlannedWorkoutRow)));

      const plannedWorkoutsById = (ids: ReadonlyArray<PlannedWorkoutId>) =>
        plannedWorkoutsWhere(sql`p."id" = any(${ids}::uuid[])`);

      const findPlannedWorkout = (userId: UserId, id: PlannedWorkoutId) =>
        plannedWorkoutsWhere(sql`p."id" = ${id}::uuid and p."userId" = ${userId}`).pipe(
          Effect.map(Arr.head),
        );

      const lockPlannedWorkouts = ({ userId, id, scope }: PlannedWorkoutTarget) =>
        returnedIds(PlannedWorkoutId)(sql`
          select p."id"
          from "plannedWorkouts" p
          join "plannedWorkouts" target
            on target."id" = ${id}::uuid and target."userId" = ${userId}
          where p."userId" = ${userId}
            and (
              p."id" = target."id"
              or (
                ${scope} = 'following'
                and p."recurrenceGroupId" = target."recurrenceGroupId"
                and p."day" > target."day"
                and p."status" = 'planned'
              )
            )
          order by p."id"
          for update of p
        `);

      const insertPlannedExercises = (
        ids: ReadonlyArray<PlannedWorkoutId>,
        exercises: ReadonlyArray<TemplateExercise>,
      ) =>
        sql`
          insert into "plannedWorkoutExercises"
            ("plannedWorkoutId", "position", "exerciseId", "targetSets", "targetRepsMin",
              "targetRepsMax", "targetRir", "restSeconds", "warmUpSets", "targetLoadKg", "loadMode")
          select w."id", r."position", r."exerciseId", r."targetSets", r."targetRepsMin",
            r."targetRepsMax", r."targetRir", r."restSeconds", r."warmUpSets", r."targetLoadKg",
            r."loadMode"
          from unnest(${ids}::uuid[]) as w("id")
          cross join jsonb_to_recordset(${JSON.stringify(
            exercises.map((exercise, position) => ({ ...exercise, position })),
          )}::jsonb) as r(
            "position" integer, "exerciseId" uuid, "targetSets" integer, "targetRepsMin" integer,
            "targetRepsMax" integer, "targetRir" numeric, "restSeconds" integer,
            "warmUpSets" integer, "targetLoadKg" numeric, "loadMode" text
          )
        `;

      const replacePlannedExercises = (
        ids: ReadonlyArray<PlannedWorkoutId>,
        exercises: ReadonlyArray<TemplateExercise>,
      ) =>
        sql`
          delete from "plannedWorkoutExercises" where "plannedWorkoutId" = any(${ids}::uuid[])
        `.pipe(Effect.andThen(insertPlannedExercises(ids, exercises)));

      const syncStateAfterEdit = (savedAt: DateTime.Utc) => sql`
        "syncStatus" = case
          when "garminWorkoutId" is not null then 'dirty'
          when "syncStatus" = 'failed' then 'pending'
          else "syncStatus"
        end,
        "syncError" = null,
        "updatedAt" = ${toDate(savedAt)}
      `;

      const hasAnyExercise = (exerciseIds: ReadonlyArray<ExerciseId>) => sql`
        exists (
          select 1 from "plannedWorkoutExercises" pe
          where pe."plannedWorkoutId" = p."id" and pe."exerciseId" = any(${exerciseIds}::uuid[])
        )
      `;

      const markLoadsStale = (
        userId: UserId,
        exerciseIds: ReadonlyArray<ExerciseId>,
        from: Day,
        changedAt: DateTime.Utc,
      ) =>
        returnedIds(PlannedWorkoutId)(sql`
          update "plannedWorkouts" p
          set "syncStatus" = 'dirty', "updatedAt" = ${toDate(changedAt)}
          where p."userId" = ${userId} and p."status" = 'planned' and p."syncStatus" = 'synced'
            and p."day" >= ${from}::date
            and ${hasAnyExercise(exerciseIds)}
          returning p."id"
        `).pipe(Effect.map(Arr.length));

      const completePlannedWorkout = (
        userId: UserId,
        id: PlannedWorkoutId | null,
        completedAt: DateTime.Utc,
      ) => sql`
        update "plannedWorkouts" set "status" = 'completed', "updatedAt" = ${toDate(completedAt)}
        where "id" = ${id}::uuid and "userId" = ${userId}
      `;

      const findStrengthSession = (userId: UserId, id: StrengthSessionId) =>
        strengthSessionsWhere(
          sql`s."id" = ${id}::uuid and s."userId" = ${userId} and s."status" <> 'dismissed'`,
        ).pipe(Effect.map(Arr.head));

      const lockStrengthSession = (userId: UserId, id: StrengthSessionId) =>
        sql`
          select s."day"::text as "day", (s."status" = 'confirmed') as "confirmed",
            s."plannedWorkoutId",
            array(
              select distinct st."exerciseId" from "sets" st where st."strengthSessionId" = s."id"
            ) as "exerciseIds"
          from "strengthSessions" s
          where s."id" = ${id}::uuid and s."userId" = ${userId} and s."status" <> 'dismissed'
          for update of s
        `.pipe(Effect.flatMap(decodeRows(SessionLinkRow)), Effect.map(Arr.head));

      const insertSets = (
        strengthSessionId: StrengthSessionId,
        exercises: ReadonlyArray<SessionExercise>,
      ) => {
        const rows = exercises.flatMap(({ exerciseId, sets }, exercisePosition) =>
          sets.map((set, index) => ({
            strengthSessionId,
            exercisePosition,
            setNumber: index + 1,
            exerciseId,
            kind: set.kind,
            load: set.load,
            reps: set.reps,
            rir: set.rir,
          })),
        );

        return Effect.when(
          sql`insert into "sets" ${sql.insert(rows)}`,
          Effect.succeed(rows.length > 0),
        );
      };

      const replaceSets = (id: StrengthSessionId, exercises: ReadonlyArray<SessionExercise>) =>
        sql`delete from "sets" where "strengthSessionId" = ${id}::uuid`.pipe(
          Effect.andThen(insertSets(id, exercises)),
        );

      const idsOf = (exercises: ReadonlyArray<SessionExercise>) =>
        exercises.map((exercise) => exercise.exerciseId);

      const saveWatchAlias = (userId: UserId, alias: NewExerciseWatchAlias) =>
        sql`
          insert into "exerciseWatchAliases"
            ("userId", "garminCategory", "garminExerciseName", "exerciseId")
          values (${userId}, ${alias.garminCategory}, ${alias.garminExerciseName},
            ${alias.exerciseId}::uuid)
          on conflict ("userId", "garminCategory", coalesce("garminExerciseName", ''))
          do update set "exerciseId" = excluded."exerciseId"
          returning "id", "garminCategory", "garminExerciseName", "exerciseId", "createdAt"
        `.pipe(
          Effect.flatMap(decodeRows(WatchAliasRow)),
          Effect.map(Arr.map((row) => new ExerciseWatchAlias(row))),
          Effect.map(Arr.head),
          Effect.flatMap(Effect.fromOption),
        );

      const latestSetsWhere = (
        userId: UserId,
        exerciseIds: ReadonlyArray<ExerciseId>,
        condition: Statement.Fragment,
      ) =>
        sql`
          with "latest" as (
            select distinct on (st."exerciseId") st."exerciseId", s."id" as "strengthSessionId",
              s."day"
            from "sets" st
            join "strengthSessions" s on s."id" = st."strengthSessionId"
            where s."userId" = ${userId} and s."status" = 'confirmed'
              and st."exerciseId" = any(${exerciseIds}::uuid[]) and ${condition}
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
        `.pipe(Effect.flatMap(decodeRows(LatestSetsRow)));

      return TrainingStore.of({
        listExercises: (userId, filter = {}) =>
          (isFiltered(filter)
            ? exercisesWhere(
                userId,
                matchesFilter(filter),
                sql`
                  order by (f."exerciseId" is not null) desc, e."popular" desc, ${byName}
                  limit ${filter.limit ?? null}::int
                `,
              )
            : exercisesWhere(userId, sql`true`)
          ).pipe(storageError("listExercises")),

        insertExercise: (record) =>
          Effect.gen(function* () {
            const id = yield* returnedId(ExerciseId)(sql`
              insert into "exercises"
                ("userId", "name", "primaryMuscleGroup", "secondaryMuscleGroups", "equipment",
                  "englishName", "garminCategory", "garminExerciseName")
              select ${record.userId}, ${record.name}, ${record.primaryMuscleGroup},
                array(select jsonb_array_elements_text(${JSON.stringify(record.secondaryMuscleGroups)}::jsonb)),
                ${record.equipment}, ${record.englishName}, ${record.garminCategory},
                ${record.garminExerciseName}
              where not exists (
                select 1 from "exercises"
                where "userId" is null and lower("name") = lower(${record.name})
              )
              on conflict do nothing
              returning "id"
            `);

            return Option.isNone(id)
              ? Option.none<Exercise>()
              : yield* findExercise(record.userId, id.value);
          }).pipe(sql.withTransaction, storageError("insertExercise")),

        findExercisesByIds: (userId, ids) =>
          exercisesWhere(userId, sql`e."id" = any(${ids}::uuid[])`).pipe(
            storageError("findExercisesByIds"),
          ),

        updateExerciseMapping: ({ userId, id, mapping, today, changedAt }) =>
          Effect.gen(function* () {
            const updated = yield* returnedId(ExerciseId)(sql`
              update "exercises"
              set "garminCategory" = ${mapping.garminCategory},
                "garminExerciseName" = ${mapping.garminExerciseName}
              where "id" = ${id}::uuid and "userId" = ${userId}
              returning "id"
            `);

            if (Option.isNone(updated)) {
              return Option.none<Exercise>();
            }

            yield* sql`
              update "plannedWorkouts" p
              set "syncStatus" = case
                  when p."syncStatus" in ('synced', 'failed') then 'dirty'
                  else p."syncStatus"
                end,
                "syncedPayloadHash" = null, "syncError" = null,
                "updatedAt" = ${toDate(changedAt)}
              where p."userId" = ${userId} and p."status" = 'planned'
                and p."day" >= ${today}::date and ${hasAnyExercise([id])}
            `;

            return yield* findExercise(userId, id);
          }).pipe(sql.withTransaction, storageError("updateExerciseMapping")),

        setExerciseFavourite: (userId, id, favourite) =>
          Effect.gen(function* () {
            yield* favourite
              ? sql`
                  insert into "exerciseFavourites" ("userId", "exerciseId")
                  select ${userId}, e."id" from "exercises" e
                  where e."id" = ${id}::uuid and (e."userId" = ${userId} or e."userId" is null)
                  on conflict do nothing
                `
              : sql`
                  delete from "exerciseFavourites"
                  where "userId" = ${userId} and "exerciseId" = ${id}::uuid
                `;

            return yield* findExercise(userId, id);
          }).pipe(sql.withTransaction, storageError("setExerciseFavourite")),

        listWatchAliases: (userId) =>
          sql`
            select "id", "garminCategory", "garminExerciseName", "exerciseId", "createdAt"
            from "exerciseWatchAliases"
            where "userId" = ${userId}
            order by "garminCategory", "garminExerciseName" nulls first, "id"
          `.pipe(
            Effect.flatMap(decodeRows(WatchAliasRow)),
            Effect.map(Arr.map((row) => new ExerciseWatchAlias(row))),
            storageError("listWatchAliases"),
          ),

        saveWatchAlias: (userId, alias) =>
          saveWatchAlias(userId, alias).pipe(storageError("saveWatchAlias")),

        removeWatchAlias: (userId, id) =>
          returnedId(ExerciseWatchAliasId)(sql`
            delete from "exerciseWatchAliases" where "id" = ${id}::uuid and "userId" = ${userId}
            returning "id"
          `).pipe(Effect.map(Option.isSome), storageError("removeWatchAlias")),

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

            yield* insertTemplateExercises(id, record.template.exercises);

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
            yield* insertTemplateExercises(id, record.template.exercises);

            return yield* findTemplate(record.userId, id);
          }).pipe(sql.withTransaction, storageError("replaceTemplate")),

        removeTemplate: (userId, id) =>
          returnedId(TemplateId)(sql`
            delete from "templates" where "id" = ${id}::uuid and "userId" = ${userId}
            returning "id"
          `).pipe(Effect.map(Option.isSome), storageError("removeTemplate")),

        listPlannedWorkouts: (userId, from, to) =>
          plannedWorkoutsWhere(
            sql`p."userId" = ${userId} and p."day" between ${from}::date and ${to}::date`,
          ).pipe(storageError("listPlannedWorkouts")),

        listWorkoutsToTakeOffWatch: (userId, kept) =>
          plannedWorkoutsWhere(sql`
            p."userId" = ${userId}
            and (p."garminWorkoutId" is not null or p."garminScheduleId" is not null)
            and (
              p."status" <> 'planned'
              or p."day" not between ${kept.from}::date and ${kept.to}::date
            )
          `).pipe(storageError("listWorkoutsToTakeOffWatch")),

        findPlannedWorkout: (userId, id) =>
          findPlannedWorkout(userId, id).pipe(storageError("findPlannedWorkout")),

        findPlannedWorkoutOnWatch: (userId, garminWorkoutId) =>
          plannedWorkoutsWhere(
            sql`p."userId" = ${userId} and p."garminWorkoutId" = ${garminWorkoutId}`,
          ).pipe(Effect.map(Arr.head), storageError("findPlannedWorkoutOnWatch")),

        insertPlannedWorkouts: (record) =>
          Effect.gen(function* () {
            const ids = yield* returnedIds(PlannedWorkoutId)(sql`
              with "series" as materialized (
                select case when ${record.recurrence !== null} then gen_random_uuid() end as "id"
              )
              insert into "plannedWorkouts"
                ("userId", "day", "title", "templateId", "recurrenceGroupId", "recurrencePattern",
                  "recurrenceUntil", "note", "syncStatus", "createdAt", "updatedAt")
              select ${record.userId}, d."day", ${record.title}, ${record.templateId}::uuid,
                "series"."id", ${record.recurrence?.pattern ?? null},
                ${record.recurrence?.until ?? null}::date, ${record.note}, ${record.syncStatus},
                ${toDate(record.savedAt)}::timestamptz, ${toDate(record.savedAt)}::timestamptz
              from "series"
              cross join unnest(${record.days}::date[]) as d("day")
              returning "id"
            `);

            yield* insertPlannedExercises(ids, record.exercises);

            return yield* plannedWorkoutsById(ids);
          }).pipe(sql.withTransaction, storageError("insertPlannedWorkouts")),

        updatePlannedWorkouts: (change) =>
          Effect.gen(function* () {
            const ids = yield* lockPlannedWorkouts(change);

            yield* sql`
              update "plannedWorkouts"
              set "title" = ${change.title}, "note" = ${change.note},
                "status" = case
                  when "id" = ${change.id}::uuid then coalesce(${change.status}, "status")
                  else "status"
                end,
                ${syncStateAfterEdit(change.savedAt)}
              where "id" = any(${ids}::uuid[])
            `;
            yield* replacePlannedExercises(ids, change.exercises);

            return yield* plannedWorkoutsById(ids);
          }).pipe(sql.withTransaction, storageError("updatePlannedWorkouts")),

        reschedulePlannedWorkouts: (move) =>
          Effect.gen(function* () {
            const ids = yield* lockPlannedWorkouts(move);

            yield* sql`
              update "plannedWorkouts" p
              set "day" = p."day" + (${move.day}::date - target."day"),
                "recurrenceUntil" = case
                  when ${move.scope} = 'following'
                    then p."recurrenceUntil" + (${move.day}::date - target."day")
                  else p."recurrenceUntil"
                end,
                ${syncStateAfterEdit(move.savedAt)}
              from (select "day" from "plannedWorkouts" where "id" = ${move.id}::uuid) target
              where p."id" = any(${ids}::uuid[])
            `;

            return yield* plannedWorkoutsById(ids);
          }).pipe(sql.withTransaction, storageError("reschedulePlannedWorkouts")),

        removePlannedWorkouts: (target) =>
          Effect.gen(function* () {
            const ids = yield* lockPlannedWorkouts(target);
            const removed = yield* plannedWorkoutsById(ids);
            const first = removed.find((workout) => workout.id === target.id);

            yield* sql`delete from "plannedWorkouts" where "id" = any(${ids}::uuid[])`;

            if (target.scope === "following" && first !== undefined) {
              yield* sql`
                update "plannedWorkouts"
                set "recurrenceUntil" = ${first.day}::date - 1
                where "userId" = ${target.userId}
                  and "recurrenceGroupId" = ${first.recurrenceGroupId}::uuid
                  and "recurrenceUntil" >= ${first.day}::date
              `;
            }

            return removed;
          }).pipe(sql.withTransaction, storageError("removePlannedWorkouts")),

        adjustPlannedWorkoutForRecovery: (record) =>
          Effect.gen(function* () {
            const adjusted = yield* returnedIds(PlannedWorkoutId)(sql`
              update "plannedWorkouts"
              set "adjustedForRecovery" = true, ${syncStateAfterEdit(record.savedAt)}
              where "id" = ${record.id}::uuid and "userId" = ${record.userId}
                and not "adjustedForRecovery"
              returning "id"
            `);

            if (adjusted.length === 0) {
              return Option.none<StoredPlannedWorkout>();
            }

            yield* replacePlannedExercises(adjusted, record.exercises);

            return yield* findPlannedWorkout(record.userId, record.id);
          }).pipe(sql.withTransaction, storageError("adjustPlannedWorkoutForRecovery")),

        recordWorkoutSync: (record) =>
          sql`
            update "plannedWorkouts"
            set "garminWorkoutId" = ${record.garminWorkoutId},
              "garminScheduleId" = ${record.garminScheduleId},
              "syncedPayloadHash" = ${record.syncedPayloadHash},
              "syncStatus" = case
                when "updatedAt" = ${toDate(record.sentVersion)} then ${record.syncStatus}
                else 'dirty'
              end,
              "syncError" = null,
              "lastSyncedAt" = case
                when ${record.syncStatus} = 'synced' then ${toDate(record.syncedAt)}::timestamptz
                else "lastSyncedAt"
              end
            where "id" = ${record.id}::uuid and "userId" = ${record.userId}
          `.pipe(
            Effect.andThen(findPlannedWorkout(record.userId, record.id)),
            sql.withTransaction,
            storageError("recordWorkoutSync"),
          ),

        recordWorkoutSyncFailure: (record) =>
          sql`
            update "plannedWorkouts"
            set "syncStatus" = 'failed', "syncError" = ${record.syncError}
            where "id" = ${record.id}::uuid and "userId" = ${record.userId}
              and "updatedAt" = ${toDate(record.sentVersion)}
          `.pipe(
            Effect.andThen(findPlannedWorkout(record.userId, record.id)),
            sql.withTransaction,
            storageError("recordWorkoutSyncFailure"),
          ),

        recordWorkoutOffWatch: (record) =>
          sql`
            update "plannedWorkouts"
            set "garminWorkoutId" = null, "garminScheduleId" = null, "syncedPayloadHash" = null,
              "syncStatus" = case when "status" = 'planned' then 'pending' else 'not_synced' end,
              "syncError" = null
            where "id" = ${record.id}::uuid and "userId" = ${record.userId}
              and "garminWorkoutId" is not distinct from ${record.garminWorkoutId}
          `.pipe(
            Effect.andThen(findPlannedWorkout(record.userId, record.id)),
            sql.withTransaction,
            storageError("recordWorkoutOffWatch"),
          ),

        insertStrengthSession: (record) =>
          Effect.gen(function* () {
            const id = yield* returnedId(StrengthSessionId)(sql`
              insert into "strengthSessions"
                ("userId", "day", "startedAt", "endedAt", "templateId", "note", "loggedAt",
                  "source", "titleSnapshot", "plannedWorkoutId", "perceivedExertion")
              values (${record.userId}, ${record.day}::date, ${toDate(record.startedAt)},
                ${toDate(record.endedAt)}, ${record.templateId}::uuid, ${record.note},
                ${toDate(record.loggedAt)}, ${record.source}, ${record.titleSnapshot},
                ${record.plannedWorkoutId}::uuid, ${record.perceivedExertion})
              returning "id"
            `).pipe(Effect.flatMap(Effect.fromOption));

            yield* insertSets(id, record.exercises);
            yield* completePlannedWorkout(record.userId, record.plannedWorkoutId, record.loggedAt);
            yield* markLoadsStale(
              record.userId,
              idsOf(record.exercises),
              record.day,
              record.loggedAt,
            );

            return yield* findStrengthSession(record.userId, id).pipe(
              Effect.flatMap(Effect.fromOption),
            );
          }).pipe(sql.withTransaction, storageError("insertStrengthSession")),

        findStrengthSession: (userId, id) =>
          findStrengthSession(userId, id).pipe(storageError("findStrengthSession")),

        replaceStrengthSession: (id, change) =>
          Effect.gen(function* () {
            const before = yield* lockStrengthSession(change.userId, id);

            if (Option.isNone(before)) {
              return Option.none<StrengthSession>();
            }

            yield* sql`
              update "strengthSessions"
              set "day" = ${change.day}::date, "startedAt" = ${toDate(change.startedAt)},
                "endedAt" = ${toDate(change.endedAt)}, "note" = ${change.note},
                "perceivedExertion" = ${change.perceivedExertion}
              where "id" = ${id}::uuid
            `;
            yield* replaceSets(id, change.exercises);

            if (before.value.confirmed) {
              yield* markLoadsStale(
                change.userId,
                [...before.value.exerciseIds, ...idsOf(change.exercises)],
                before.value.day < change.day ? before.value.day : change.day,
                change.savedAt,
              );
            }

            return yield* findStrengthSession(change.userId, id);
          }).pipe(sql.withTransaction, storageError("replaceStrengthSession")),

        removeStrengthSession: (userId, id, removedAt) =>
          Effect.gen(function* () {
            const before = yield* lockStrengthSession(userId, id);

            if (Option.isNone(before)) {
              return false;
            }

            const { confirmed, day, exerciseIds, plannedWorkoutId } = before.value;

            if (!confirmed) {
              yield* sql`
                update "strengthSessions" set "status" = 'dismissed' where "id" = ${id}::uuid
              `;

              return true;
            }

            yield* sql`delete from "strengthSessions" where "id" = ${id}::uuid`;
            yield* sql`
              update "plannedWorkouts" p
              set "status" = 'planned', "updatedAt" = ${toDate(removedAt)}
              where p."id" = ${plannedWorkoutId}::uuid and p."status" = 'completed'
                and not exists (
                  select 1 from "strengthSessions" s
                  where s."plannedWorkoutId" = p."id" and s."status" = 'confirmed'
                )
            `;
            yield* markLoadsStale(userId, exerciseIds, day, removedAt);

            return true;
          }).pipe(sql.withTransaction, storageError("removeStrengthSession")),

        listStrengthSessions: (userId, from, to) =>
          strengthSessionsWhere(
            sql`s."userId" = ${userId} and s."status" = 'confirmed'
              and s."day" between ${from}::date and ${to}::date`,
          ).pipe(storageError("listStrengthSessions")),

        findLatestSets: (userId, exerciseIds) =>
          latestSetsWhere(userId, exerciseIds, sql`true`).pipe(storageError("findLatestSets")),

        findLatestSetsBefore: (userId, exerciseIds, day) =>
          latestSetsWhere(userId, exerciseIds, sql`s."day" < ${day}::date`).pipe(
            storageError("findLatestSetsBefore"),
          ),

        listImportedActivityIds: (userId, activityIds) =>
          returnedIds(ActivityId)(sql`
            select "telemetryActivityId" as "id"
            from "strengthSessions"
            where "userId" = ${userId} and "telemetryActivityId" = any(${activityIds}::uuid[])
          `).pipe(storageError("listImportedActivityIds")),

        listWorkoutDrafts: (userId) =>
          strengthSessionsWhere(sql`s."userId" = ${userId} and s."status" = 'draft'`).pipe(
            Effect.map(Arr.reverse),
            storageError("listWorkoutDrafts"),
          ),

        insertWorkoutDraft: (record) =>
          Effect.gen(function* () {
            const id = yield* returnedId(StrengthSessionId)(sql`
              insert into "strengthSessions"
                ("userId", "day", "startedAt", "endedAt", "templateId", "note", "loggedAt",
                  "status", "source", "titleSnapshot", "telemetryActivityId", "plannedWorkoutId",
                  "perceivedExertion", "draftReview")
              values (${record.userId}, ${record.day}::date, ${toDate(record.startedAt)},
                ${toDate(record.endedAt)}, ${record.templateId}::uuid, ${record.note},
                ${toDate(record.loggedAt)}, 'draft', ${record.source}, ${record.titleSnapshot},
                ${record.telemetryActivityId}::uuid, ${record.plannedWorkoutId}::uuid,
                ${record.perceivedExertion}, ${JSON.stringify(record.draftReview)}::jsonb)
              on conflict ("userId", "telemetryActivityId") where "telemetryActivityId" is not null
              do nothing
              returning "id"
            `);

            if (Option.isNone(id)) {
              return Option.none<StrengthSession>();
            }

            yield* insertSets(id.value, record.exercises);

            return yield* findStrengthSession(record.userId, id.value);
          }).pipe(sql.withTransaction, storageError("insertWorkoutDraft")),

        replaceWorkoutDraft: (id, record) =>
          Effect.gen(function* () {
            const draft = yield* lockStrengthSession(record.userId, id);

            if (Option.isNone(draft) || draft.value.confirmed) {
              return Option.none<StrengthSession>();
            }

            yield* sql`
              update "strengthSessions"
              set "draftReview" = ${JSON.stringify(record.draftReview)}::jsonb,
                "note" = ${record.note},
                "perceivedExertion" = ${record.perceivedExertion}
              where "id" = ${id}::uuid
            `;
            yield* replaceSets(id, record.exercises);

            return yield* findStrengthSession(record.userId, id);
          }).pipe(sql.withTransaction, storageError("replaceWorkoutDraft")),

        confirmWorkoutDraft: (id, record) =>
          Effect.gen(function* () {
            const draft = yield* lockStrengthSession(record.userId, id);

            if (Option.isNone(draft) || draft.value.confirmed) {
              return Option.none<ConfirmedDraft>();
            }

            yield* sql`
              update "strengthSessions"
              set "status" = 'confirmed', "draftReview" = null, "note" = ${record.note},
                "perceivedExertion" = ${record.perceivedExertion}
              where "id" = ${id}::uuid
            `;
            yield* replaceSets(id, record.exercises);
            yield* Effect.forEach(record.aliases, (alias) => saveWatchAlias(record.userId, alias), {
              discard: true,
            });
            yield* completePlannedWorkout(
              record.userId,
              draft.value.plannedWorkoutId,
              record.confirmedAt,
            );

            const stalePlannedWorkouts = yield* markLoadsStale(
              record.userId,
              idsOf(record.exercises),
              draft.value.day,
              record.confirmedAt,
            );

            return Option.map(
              yield* findStrengthSession(record.userId, id),
              (strengthSession): ConfirmedDraft => ({ strengthSession, stalePlannedWorkouts }),
            );
          }).pipe(sql.withTransaction, storageError("confirmWorkoutDraft")),

        findSyncSettings: (userId) =>
          sql`
            select "autoPushEnabled", "horizonDays", "updatedAt"
            from "trainingSyncSettings"
            where "userId" = ${userId}
          `.pipe(
            Effect.flatMap(decodeRows(SyncSettingsRow)),
            Effect.map(Arr.map((row) => new TrainingSyncSettings(row))),
            Effect.map(Arr.head),
            storageError("findSyncSettings"),
          ),

        acquirePushLease: (userId, leaseMs) =>
          sql`
            insert into "trainingSyncSettings" as s ("userId", "updatedAt", "pushLockedUntil")
            values (${userId}, null,
              date_trunc('milliseconds', now()) + ${leaseMs}::float8 * interval '1 millisecond')
            on conflict ("userId") do update set "pushLockedUntil" = excluded."pushLockedUntil"
            where s."pushLockedUntil" is null or s."pushLockedUntil" < now()
            returning s."pushLockedUntil"
          `.pipe(
            Effect.flatMap(decodeRows(PushLeaseRow)),
            Effect.map(Arr.map((row) => row.pushLockedUntil)),
            Effect.map(Arr.head),
            storageError("acquirePushLease"),
          ),

        releasePushLease: (userId, lockedUntil) =>
          sql`
            update "trainingSyncSettings" set "pushLockedUntil" = null
            where "userId" = ${userId} and "pushLockedUntil" = ${toDate(lockedUntil)}
          `.pipe(Effect.asVoid, storageError("releasePushLease")),

        saveSyncSettings: (userId, preferences, savedAt) =>
          Effect.gen(function* () {
            yield* sql`
              insert into "trainingSyncSettings"
                ("userId", "autoPushEnabled", "horizonDays", "updatedAt")
              values (${userId}, ${preferences.autoPushEnabled}, ${preferences.horizonDays},
                ${toDate(savedAt)})
              on conflict ("userId") do update
              set "autoPushEnabled" = excluded."autoPushEnabled",
                "horizonDays" = excluded."horizonDays", "updatedAt" = excluded."updatedAt"
            `;
            yield* sql`
              update "plannedWorkouts"
              set "syncStatus" = ${preferences.autoPushEnabled ? "pending" : "not_synced"}
              where "userId" = ${userId} and "status" = 'planned'
                and "syncStatus" = ${preferences.autoPushEnabled ? "not_synced" : "pending"}
            `;

            return new TrainingSyncSettings({ ...preferences, updatedAt: savedAt });
          }).pipe(sql.withTransaction, storageError("saveSyncSettings")),
      });
    }),
  ),
};
