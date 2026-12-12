import { searchWords } from "@body-os/client-runtime/nutrition";
import type { Day } from "@body-os/domain/telemetry/day";
import { Exercise } from "@body-os/domain/training/exercise";
import type { Equipment, ExerciseId, MuscleGroup } from "@body-os/domain/training/exercise";
import { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { Template } from "@body-os/domain/training/template";
import { Array as Arr, Context, DateTime, Effect, Layer, Option, Schema } from "effect";

import { openSqlite } from "../../../shared/sqlite.ts";
import type { SqliteDatabase } from "../../../shared/sqlite.ts";
import { SessionDraft } from "../session-draft.ts";
import { TrainingStorageError } from "./training-storage.errors.ts";

export type ExerciseTab = "recent" | "favourites" | "all" | "custom" | "unmapped";

export interface ExerciseSearch {
  readonly query: string;
  readonly tab: ExerciseTab;
  readonly muscleGroup?: MuscleGroup | undefined;
  readonly equipment?: Equipment | undefined;
  readonly limit?: number | undefined;
}

export interface PendingSessionWrite {
  readonly seq: number;
  readonly session: NewStrengthSession;
  readonly createdAt: DateTime.Utc;
  readonly lastError: Option.Option<string>;
}

type Stored<A> = Effect.Effect<A, TrainingStorageError>;

export interface TrainingLocalStoreApi {
  readonly saveExercises: (exercises: ReadonlyArray<Exercise>) => Stored<void>;
  readonly replaceExercises: (catalog: ReadonlyArray<Exercise>) => Stored<void>;
  readonly listExercises: Stored<ReadonlyArray<Exercise>>;
  readonly markExercisesUsed: (
    exerciseIds: ReadonlyArray<ExerciseId>,
    usedAt: DateTime.Utc,
  ) => Stored<void>;
  readonly setExerciseFavouriteLocal: (id: ExerciseId, favourite: boolean) => Stored<void>;
  readonly listRecentExercises: (limit: number) => Stored<ReadonlyArray<Exercise>>;
  readonly searchLocalExercises: (search: ExerciseSearch) => Stored<ReadonlyArray<Exercise>>;
  readonly replaceTemplates: (templates: ReadonlyArray<Template>) => Stored<void>;
  readonly listTemplates: Stored<ReadonlyArray<Template>>;
  readonly replacePlannedWorkouts: (
    from: Day,
    to: Day,
    workouts: ReadonlyArray<PlannedWorkout>,
  ) => Stored<void>;
  readonly listPlannedWorkouts: (from: Day, to: Day) => Stored<ReadonlyArray<PlannedWorkout>>;
  readonly loadActiveDraft: Stored<Option.Option<SessionDraft>>;
  readonly saveActiveDraft: (draft: SessionDraft) => Stored<void>;
  readonly clearActiveDraft: Stored<void>;
  readonly enqueueSessionWrite: (session: NewStrengthSession) => Stored<void>;
  readonly listPendingSessionWrites: Stored<ReadonlyArray<PendingSessionWrite>>;
  readonly removePendingSessionWrite: (seq: number) => Stored<void>;
  readonly recordPendingSessionWriteError: (seq: number, error: string) => Stored<void>;
}

export class TrainingLocalStore extends Context.Service<
  TrainingLocalStore,
  TrainingLocalStoreApi
>()("body-os/mobile/training/TrainingLocalStore") {}

const SCHEMA_VERSION = 3;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS training_exercises (
  id TEXT PRIMARY KEY,
  words TEXT NOT NULL,
  primary_muscle TEXT NOT NULL,
  equipment TEXT,
  popular INTEGER NOT NULL,
  favourite INTEGER NOT NULL,
  built_in INTEGER NOT NULL,
  last_used_at TEXT,
  exercise_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS active_workout_draft (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  draft_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_session_writes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  session_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS training_templates_cache (
  position INTEGER PRIMARY KEY,
  template_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS training_planned_workouts_cache (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  position INTEGER NOT NULL,
  workout_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS training_planned_workouts_cache_day
  ON training_planned_workouts_cache (day);
`;

const UPGRADE_ACTIVE_DRAFT = `
UPDATE active_workout_draft SET draft_json = json_set(draft_json, '$.exercises', json((
  SELECT json_group_array(json_set(
    exercise.value,
    '$.key', exercise.value ->> '$.sets[0].key',
    '$.bodyweight', json('false'),
    '$.targetRir', NULL,
    '$.loadPrescribed', json('false')
  ))
  FROM json_each(draft_json, '$.exercises') AS exercise
)))
`;

const UPGRADE_EXERCISE_LAST_USED = `
UPDATE training_exercises
SET exercise_json = json_set(exercise_json, '$.lastUsedAt', last_used_at)
WHERE json_type(exercise_json, '$.lastUsedAt') IS NULL
`;

const INSERT_TEMPLATES = `
INSERT INTO training_templates_cache (position, template_json)
SELECT key, value FROM json_each(?)
`;

const UPSERT_PLANNED_WORKOUTS = `
INSERT INTO training_planned_workouts_cache (id, day, position, workout_json)
SELECT value ->> '$.id', value ->> '$.day', key, value FROM json_each(?)
WHERE true
ON CONFLICT (id) DO UPDATE SET
  day = excluded.day,
  position = excluded.position,
  workout_json = excluded.workout_json
`;

const UPSERT_EXERCISES = `
INSERT INTO training_exercises
  (id, words, primary_muscle, equipment, popular, favourite, built_in, last_used_at, exercise_json)
SELECT
  value ->> '$.exercise.id',
  value ->> '$.words',
  value ->> '$.exercise.primaryMuscleGroup',
  value ->> '$.exercise.equipment',
  value ->> '$.exercise.popular',
  value ->> '$.exercise.favourite',
  value ->> '$.exercise.builtIn',
  value ->> '$.exercise.lastUsedAt',
  value -> '$.exercise'
FROM json_each(?)
WHERE true
ON CONFLICT (id) DO UPDATE SET
  words = excluded.words,
  primary_muscle = excluded.primary_muscle,
  equipment = excluded.equipment,
  popular = excluded.popular,
  favourite = excluded.favourite,
  built_in = excluded.built_in,
  last_used_at = nullif(max(coalesce(training_exercises.last_used_at, ''), coalesce(excluded.last_used_at, '')), ''),
  exercise_json = CASE
    WHEN coalesce(training_exercises.last_used_at, '') > coalesce(excluded.last_used_at, '')
      THEN json_set(excluded.exercise_json, '$.lastUsedAt', training_exercises.last_used_at)
    ELSE excluded.exercise_json
  END
`;

const SEARCH_LIMIT = 50;

const CachedExercises = Schema.Array(Schema.Struct({ words: Schema.String, exercise: Exercise }));

const Ids = Schema.Array(Schema.String);

const ExerciseRow = Schema.Struct({ exercise_json: Schema.fromJsonString(Exercise) });

const Templates = Schema.Array(Template);

const TemplateRow = Schema.Struct({ template_json: Schema.fromJsonString(Template) });

const PlannedWorkouts = Schema.Array(PlannedWorkout);

const PlannedWorkoutRow = Schema.Struct({ workout_json: Schema.fromJsonString(PlannedWorkout) });

const DraftRow = Schema.Struct({ draft_json: Schema.fromJsonString(SessionDraft) });

const PendingRow = Schema.Struct({
  seq: Schema.Int,
  session_json: Schema.fromJsonString(NewStrengthSession),
  created_at: Schema.DateTimeUtcFromString,
  last_error: Schema.OptionFromNullOr(Schema.String),
});

const wordsOf = ({ name, englishName, garminCategory }: Exercise) =>
  ` ${searchWords(`${name} ${englishName ?? ""} ${garminCategory ?? ""}`).join(" ")} `;

const tabConditions: Record<ExerciseTab, ReadonlyArray<string>> = {
  recent: ["last_used_at IS NOT NULL"],
  favourites: ["favourite = 1"],
  all: [],
  custom: ["built_in = 0"],
  unmapped: ["exercise_json ->> '$.garminExerciseName' IS NULL"],
};

const searchStatement = ({ query, tab, muscleGroup, equipment, limit }: ExerciseSearch) => {
  const words = searchWords(query);

  const conditions = [
    ...tabConditions[tab],
    ...words.map(() => "instr(words, ?) > 0"),
    ...(muscleGroup === undefined ? [] : ["primary_muscle = ?"]),
    ...(equipment === undefined ? [] : ["equipment = ?"]),
  ];

  const filters = [muscleGroup, equipment].filter((value) => value !== undefined);
  const prefixes = words.map((word) => ` ${word}`);
  const startsWords = ["true", ...words.map(() => "instr(words, ?) > 0")].join(" AND ");

  const ranked = {
    order: `CASE
      WHEN favourite = 1 OR last_used_at IS NOT NULL THEN 0
      WHEN popular = 1 THEN 1
      ELSE 2
    END, (${startsWords}) DESC, last_used_at DESC, words`,
    params: prefixes,
  };

  const { order, params } =
    tab === "recent" ? { order: "last_used_at DESC, words", params: [] } : ranked;

  return {
    source: `SELECT exercise_json FROM training_exercises WHERE ${["true", ...conditions].join(" AND ")} ORDER BY ${order} LIMIT ?`,
    params: [...words, ...filters, ...params, limit ?? SEARCH_LIMIT],
  };
};

export const layerSqlite = (
  open: Effect.Effect<SqliteDatabase, TrainingStorageError>,
): Layer.Layer<TrainingLocalStore, TrainingStorageError> =>
  Layer.effect(
    TrainingLocalStore,
    Effect.gen(function* () {
      const { exec, run, rows, json, serialized, transaction, migrate } = yield* openSqlite(
        open,
        (operation) => (cause) => new TrainingStorageError({ operation, cause }),
      );

      yield* migrate("create the training storage", SCHEMA_VERSION, (from) =>
        Effect.gen(function* () {
          yield* exec("create the training storage", SCHEMA);

          if (from === 1) {
            yield* exec("upgrade the Strength Session in progress", UPGRADE_ACTIVE_DRAFT);
          }

          if (from > 0 && from < 3) {
            yield* exec("upgrade cached Exercises", UPGRADE_EXERCISE_LAST_USED);
          }
        }),
      );

      const upsertExercises = (operation: string, exercises: ReadonlyArray<Exercise>) =>
        json(
          operation,
          CachedExercises,
          exercises.map((exercise) => ({ words: wordsOf(exercise), exercise })),
        ).pipe(Effect.flatMap((encoded) => run(operation, UPSERT_EXERCISES, [encoded])));

      const exercisesIn = (found: ReadonlyArray<typeof ExerciseRow.Type>) =>
        found.map(({ exercise_json }) => exercise_json);

      const searchLocalExercises = (search: ExerciseSearch) => {
        const { source, params } = searchStatement(search);

        return serialized(
          Effect.map(rows("search the Exercise Catalog", ExerciseRow, source, params), exercisesIn),
        );
      };

      return TrainingLocalStore.of({
        saveExercises: (exercises) => serialized(upsertExercises("save Exercises", exercises)),
        replaceExercises: (catalog) =>
          transaction(
            "save the Exercise Catalog",
            Effect.gen(function* () {
              const operation = "save the Exercise Catalog";

              const ids = yield* json(
                operation,
                Ids,
                catalog.map(({ id }) => id),
              );

              yield* upsertExercises(operation, catalog);
              yield* run(
                operation,
                "DELETE FROM training_exercises WHERE id NOT IN (SELECT value FROM json_each(?))",
                [ids],
              );
            }),
          ),
        listExercises: serialized(
          Effect.map(
            rows(
              "read the Exercise Catalog",
              ExerciseRow,
              "SELECT exercise_json FROM training_exercises ORDER BY words",
            ),
            exercisesIn,
          ),
        ),
        markExercisesUsed: (exerciseIds, usedAt) => {
          const iso = DateTime.formatIso(usedAt);

          return serialized(
            Effect.flatMap(json("mark Exercises as used", Ids, exerciseIds), (ids) =>
              run(
                "mark Exercises as used",
                "UPDATE training_exercises SET last_used_at = max(coalesce(last_used_at, ''), ?), exercise_json = json_set(exercise_json, '$.lastUsedAt', max(coalesce(last_used_at, ''), ?)) WHERE id IN (SELECT value FROM json_each(?))",
                [iso, iso, ids],
              ),
            ),
          );
        },
        setExerciseFavouriteLocal: (id, favourite) =>
          serialized(
            run(
              "mark a favourite Exercise",
              "UPDATE training_exercises SET favourite = ?, exercise_json = json_set(exercise_json, '$.favourite', json(?)) WHERE id = ?",
              [favourite ? 1 : 0, String(favourite), id],
            ),
          ),
        listRecentExercises: (limit) => searchLocalExercises({ query: "", tab: "recent", limit }),
        searchLocalExercises,
        replaceTemplates: (templates) =>
          transaction(
            "save the Templates",
            Effect.gen(function* () {
              const operation = "save the Templates";
              const encoded = yield* json(operation, Templates, templates);

              yield* run(operation, "DELETE FROM training_templates_cache");
              yield* run(operation, INSERT_TEMPLATES, [encoded]);
            }),
          ),
        listTemplates: serialized(
          Effect.map(
            rows(
              "read the Templates",
              TemplateRow,
              "SELECT template_json FROM training_templates_cache ORDER BY position",
            ),
            (found) => found.map(({ template_json }) => template_json),
          ),
        ),
        replacePlannedWorkouts: (from, to, workouts) =>
          transaction(
            "save the Planned Workouts",
            Effect.gen(function* () {
              const operation = "save the Planned Workouts";
              const encoded = yield* json(operation, PlannedWorkouts, workouts);

              yield* run(
                operation,
                "DELETE FROM training_planned_workouts_cache WHERE day BETWEEN ? AND ?",
                [from, to],
              );
              yield* run(operation, UPSERT_PLANNED_WORKOUTS, [encoded]);
            }),
          ),
        listPlannedWorkouts: (from, to) =>
          serialized(
            Effect.map(
              rows(
                "read the Planned Workouts",
                PlannedWorkoutRow,
                "SELECT workout_json FROM training_planned_workouts_cache WHERE day BETWEEN ? AND ? ORDER BY day, position",
                [from, to],
              ),
              (found) => found.map(({ workout_json }) => workout_json),
            ),
          ),
        loadActiveDraft: serialized(
          Effect.map(
            rows(
              "read the Strength Session in progress",
              DraftRow,
              "SELECT draft_json FROM active_workout_draft",
            ),
            (found) => Option.map(Arr.head(found), ({ draft_json }) => draft_json),
          ),
        ),
        saveActiveDraft: (draft) =>
          serialized(
            Effect.gen(function* () {
              const operation = "save the Strength Session in progress";
              const encoded = yield* json(operation, SessionDraft, draft);

              yield* run(
                operation,
                "INSERT INTO active_workout_draft (id, draft_json, updated_at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET draft_json = excluded.draft_json, updated_at = excluded.updated_at",
                [encoded, DateTime.formatIso(yield* DateTime.now)],
              );
            }),
          ),
        clearActiveDraft: serialized(
          run("forget the Strength Session in progress", "DELETE FROM active_workout_draft"),
        ),
        enqueueSessionWrite: (session) =>
          serialized(
            Effect.gen(function* () {
              const operation = "queue a Strength Session";
              const encoded = yield* json(operation, NewStrengthSession, session);

              yield* run(
                operation,
                "INSERT INTO pending_session_writes (session_json, created_at) VALUES (?, ?)",
                [encoded, DateTime.formatIso(yield* DateTime.now)],
              );
            }),
          ),
        listPendingSessionWrites: serialized(
          Effect.map(
            rows(
              "read the queued Strength Sessions",
              PendingRow,
              "SELECT seq, session_json, created_at, last_error FROM pending_session_writes ORDER BY seq",
            ),
            (found) =>
              found.map(({ seq, session_json, created_at, last_error }) => ({
                seq,
                session: session_json,
                createdAt: created_at,
                lastError: last_error,
              })),
          ),
        ),
        removePendingSessionWrite: (seq) =>
          serialized(
            run(
              "settle a queued Strength Session",
              "DELETE FROM pending_session_writes WHERE seq = ?",
              [seq],
            ),
          ),
        recordPendingSessionWriteError: (seq, error) =>
          serialized(
            run(
              "note why a Strength Session was not sent",
              "UPDATE pending_session_writes SET last_error = ? WHERE seq = ?",
              [error, seq],
            ),
          ),
      });
    }),
  );
