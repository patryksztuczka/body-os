import { searchWords } from "@body-os/client-runtime/nutrition";
import { Exercise } from "@body-os/domain/training/exercise";
import type { Equipment, ExerciseId, MuscleGroup } from "@body-os/domain/training/exercise";
import { NewStrengthSession } from "@body-os/domain/training/strength-session";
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

const SCHEMA_VERSION = 1;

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
`;

const UPSERT_EXERCISES = `
INSERT INTO training_exercises
  (id, words, primary_muscle, equipment, popular, favourite, built_in, exercise_json)
SELECT
  value ->> '$.exercise.id',
  value ->> '$.words',
  value ->> '$.exercise.primaryMuscleGroup',
  value ->> '$.exercise.equipment',
  value ->> '$.exercise.popular',
  value ->> '$.exercise.favourite',
  value ->> '$.exercise.builtIn',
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
  exercise_json = excluded.exercise_json
`;

const SEARCH_LIMIT = 50;

const CachedExercises = Schema.Array(Schema.Struct({ words: Schema.String, exercise: Exercise }));

const Ids = Schema.Array(Schema.String);

const ExerciseRow = Schema.Struct({ exercise_json: Schema.fromJsonString(Exercise) });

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

      yield* migrate("create the training storage", SCHEMA_VERSION, () =>
        exec("create the training storage", SCHEMA),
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
        markExercisesUsed: (exerciseIds, usedAt) =>
          serialized(
            Effect.flatMap(json("mark Exercises as used", Ids, exerciseIds), (ids) =>
              run(
                "mark Exercises as used",
                "UPDATE training_exercises SET last_used_at = max(coalesce(last_used_at, ''), ?) WHERE id IN (SELECT value FROM json_each(?))",
                [DateTime.formatIso(usedAt), ids],
              ),
            ),
          ),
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
