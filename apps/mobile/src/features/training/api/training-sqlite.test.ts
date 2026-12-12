import { Day } from "@body-os/domain/telemetry/day";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { assert, describe, it } from "@effect/vitest";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { phoneDatabase } from "../../../shared/testing/phone-database.ts";
import { addExercise, addSet, adHocSession, setSessionNote } from "../session-draft.ts";
import {
  bench,
  plannedWorkoutOf,
  squat,
  templateOf,
  today,
} from "../testing/training-in-memory.ts";
import { layerMemory } from "../testing/training-storage-in-memory.ts";
import { layerSqlite, TrainingLocalStore } from "./training-sqlite.ts";
import type { ExerciseSearch } from "./training-sqlite.ts";

const exerciseOf = (
  n: number,
  name: string,
  englishName: string | null,
  fields: Partial<
    Pick<
      Exercise,
      | "primaryMuscleGroup"
      | "equipment"
      | "builtIn"
      | "garminCategory"
      | "garminExerciseName"
      | "popular"
      | "favourite"
      | "lastUsedAt"
    >
  > = {},
) =>
  new Exercise({
    id: ExerciseId.make(`00000000-0000-4000-8000-${String(n).padStart(12, "0")}`),
    name: ExerciseName.make(name),
    primaryMuscleGroup: "chest",
    secondaryMuscleGroups: [],
    equipment: "barbell",
    builtIn: true,
    englishName,
    garminCategory: "UNKNOWN",
    garminExerciseName: "UNKNOWN",
    popular: false,
    favourite: false,
    lastUsedAt: null,
    ...fields,
  });

const benchPress = exerciseOf(11, "Wyciskanie sztangi leżąc", "Barbell Bench Press", {
  garminCategory: "BENCH_PRESS",
  popular: true,
});

const backSquat = exerciseOf(12, "Przysiad ze sztangą", "Barbell Back Squat", {
  primaryMuscleGroup: "quadriceps",
  garminCategory: "SQUAT",
  popular: true,
});

const pulldown = exerciseOf(13, "Ściąganie drążka", "Lat Pulldown", {
  primaryMuscleGroup: "back",
  equipment: "cable",
  garminCategory: "PULL_UP",
});

const plateRaise = exerciseOf(14, "Unoszenie talerza", "Plate Raise", {
  primaryMuscleGroup: "shoulders",
  equipment: "other",
});

const ownLunge = exerciseOf(15, "Łódka na jednej nodze", null, {
  primaryMuscleGroup: "glutes",
  equipment: "bodyweight",
  builtIn: false,
  garminCategory: null,
  garminExerciseName: null,
});

const catalog = [benchPress, backSquat, pulldown, plateRaise, ownLunge];

const at = (iso: string) => DateTime.makeUnsafe(iso);

const inStore = it.layer(layerMemory);

const namesFor = (search: Partial<ExerciseSearch>) =>
  TrainingLocalStore.use((store) =>
    Effect.map(store.searchLocalExercises({ query: "", tab: "all", ...search }), (found) =>
      found.map(({ name }) => name),
    ),
  );

describe("the Exercise Catalog on the phone", () => {
  inStore("search", (it) => {
    it.effect.each([
      ["wyciskanie", benchPress],
      ["bench", benchPress],
      ["przysiad", backSquat],
      ["SQUAT", backSquat],
      ["ściąganie", pulldown],
      ["sciaganie drazka", pulldown],
      ["pull_up", pulldown],
      ["lodka", ownLunge],
      ["ŁÓDKA", ownLunge],
    ] as const)("finds %s by Polish name, English name or Garmin category", ([query, found]) =>
      Effect.gen(function* () {
        yield* TrainingLocalStore.use((store) => store.replaceExercises(catalog));

        assert.deepStrictEqual(yield* namesFor({ query }), [found.name]);
      }),
    );

    it.effect("wants every word of the query and finds nothing for an unknown one", () =>
      Effect.gen(function* () {
        yield* TrainingLocalStore.use((store) => store.replaceExercises(catalog));

        assert.deepStrictEqual(yield* namesFor({ query: "barbell back" }), [backSquat.name]);
        assert.deepStrictEqual(yield* namesFor({ query: "barbell kettlebell" }), []);
      }),
    );
  });

  it.effect("ranks favourites and recent ones, then popular, then word starts, then the rest", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;
      const inside = exerciseOf(21, "A", "Plates");
      const prefix = exerciseOf(22, "B", "Lat Stretch");
      const popular = exerciseOf(23, "C", "Flat Press", { popular: true });
      const popularPrefix = exerciseOf(24, "D", "Lat Row", { popular: true });
      const favourite = exerciseOf(25, "E", "Platform Jump", { favourite: true });
      const recent = exerciseOf(26, "F", "Lateral Raise");

      yield* store.replaceExercises([inside, prefix, popular, popularPrefix, favourite, recent]);
      yield* store.markExercisesUsed([recent.id], at("2026-12-01T10:00:00.000Z"));

      assert.deepStrictEqual(yield* namesFor({ query: "lat" }), [
        recent.name,
        favourite.name,
        popularPrefix.name,
        popular.name,
        prefix.name,
        inside.name,
      ]);
      assert.deepStrictEqual(yield* namesFor({ query: "lat", limit: 2 }), [
        recent.name,
        favourite.name,
      ]);
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("narrows by tab, Muscle Group and equipment", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;

      yield* store.replaceExercises(catalog);
      yield* store.setExerciseFavouriteLocal(pulldown.id, true);

      assert.deepStrictEqual(yield* namesFor({ tab: "favourites" }), [pulldown.name]);
      assert.deepStrictEqual(yield* namesFor({ tab: "custom" }), [ownLunge.name]);
      assert.deepStrictEqual(yield* namesFor({ tab: "unmapped" }), [ownLunge.name]);
      assert.deepStrictEqual(yield* namesFor({ tab: "recent" }), []);
      assert.deepStrictEqual(yield* namesFor({ muscleGroup: "quadriceps" }), [backSquat.name]);
      assert.deepStrictEqual(yield* namesFor({ equipment: "cable", muscleGroup: "back" }), [
        pulldown.name,
      ]);
      assert.deepStrictEqual(
        yield* namesFor({ query: "barbell", muscleGroup: "chest", equipment: "barbell" }),
        [benchPress.name],
      );
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("lists recent Exercises newest first and never moves one back in time", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;
      const earlier = at("2026-12-05T10:00:00.000Z");
      const newer = at("2026-12-06T10:00:00.000Z");

      yield* store.replaceExercises(catalog);
      yield* store.markExercisesUsed([benchPress.id, backSquat.id], earlier);
      yield* store.markExercisesUsed([pulldown.id], newer);
      yield* store.markExercisesUsed([pulldown.id], at("2026-12-01T10:00:00.000Z"));

      const recent = yield* store.listRecentExercises(2);

      assert.deepStrictEqual(
        recent.map(({ id, lastUsedAt }) => [id, lastUsedAt]),
        [
          [pulldown.id, newer],
          [backSquat.id, earlier],
        ],
      );
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("stores server lastUsedAt and keeps a newer local timestamp on replace", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;
      const serverBenchTime = at("2026-12-04T10:00:00.000Z");
      const serverPulldownTime = at("2026-12-05T10:00:00.000Z");
      const localPulldownTime = at("2026-12-06T10:00:00.000Z");
      const newerServerBenchTime = at("2026-12-07T10:00:00.000Z");

      const serverBench = new Exercise(
        Object.assign({}, benchPress, { lastUsedAt: serverBenchTime }),
      );

      const serverPulldown = new Exercise(
        Object.assign({}, pulldown, { lastUsedAt: serverPulldownTime }),
      );

      yield* store.replaceExercises([serverBench, serverPulldown, backSquat]);
      assert.deepStrictEqual(yield* namesFor({ tab: "recent" }), [pulldown.name, benchPress.name]);

      yield* store.markExercisesUsed([pulldown.id], localPulldownTime);

      const refreshedBench = new Exercise(
        Object.assign({}, benchPress, { lastUsedAt: newerServerBenchTime }),
      );

      yield* store.replaceExercises([refreshedBench, serverPulldown]);

      assert.deepStrictEqual(yield* namesFor({ tab: "recent" }), [benchPress.name, pulldown.name]);
      assert.deepStrictEqual(yield* store.listExercises, [
        new Exercise(Object.assign({}, pulldown, { lastUsedAt: localPulldownTime })),
        refreshedBench,
      ]);

      yield* store.saveExercises([ownLunge]);

      assert.strictEqual((yield* store.listExercises).length, 3);
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect(
    "migrates cached Exercises from version 2 by copying last_used_at into exercise_json",
    () =>
      Effect.gen(function* () {
        const db = phoneDatabase();
        const open = layerSqlite(Effect.succeed({ ...db, closeAsync: async () => undefined }));
        const usedAt = at("2026-12-06T10:00:00.000Z");

        yield* TrainingLocalStore.use((store) =>
          Effect.andThen(
            store.replaceExercises([pulldown, benchPress]),
            store.markExercisesUsed([pulldown.id], usedAt),
          ),
        ).pipe(Effect.provide(open));

        yield* Effect.promise(() =>
          db.execAsync(`
          UPDATE training_exercises SET exercise_json = json_remove(exercise_json, '$.lastUsedAt');
          PRAGMA user_version = 2;
        `),
        );

        yield* Effect.gen(function* () {
          const store = yield* TrainingLocalStore;

          assert.deepStrictEqual(yield* store.listExercises, [
            new Exercise(Object.assign({}, pulldown, { lastUsedAt: usedAt })),
            benchPress,
          ]);
          assert.deepStrictEqual(
            (yield* store.listRecentExercises(10)).map(({ id }) => id),
            [pulldown.id],
          );
        }).pipe(Effect.provide(open));
      }),
  );

  it.effect("gives the Exercise back with the favourite mark changed on the phone", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;

      yield* store.saveExercises([benchPress]);
      yield* store.setExerciseFavouriteLocal(benchPress.id, true);
      assert.deepStrictEqual(yield* store.listExercises, [
        exerciseOf(11, "Wyciskanie sztangi leżąc", "Barbell Bench Press", {
          garminCategory: "BENCH_PRESS",
          popular: true,
          favourite: true,
        }),
      ]);

      yield* store.setExerciseFavouriteLocal(benchPress.id, false);
      assert.deepStrictEqual(yield* store.listExercises, [benchPress]);
    }).pipe(Effect.provide(layerMemory)),
  );
});

describe("the Strength Session in progress", () => {
  const draft = setSessionNote(
    addExercise(adHocSession(at("2026-12-06T07:00:00.000Z")), bench),
    "Rozgrzany",
  );

  it.effect("is one draft, replaced by each save until it is cleared", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;

      assert.deepStrictEqual(yield* store.loadActiveDraft, Option.none());

      yield* store.saveActiveDraft(draft);
      yield* store.saveActiveDraft(addExercise(draft, squat));
      assert.deepStrictEqual(yield* store.loadActiveDraft, Option.some(addExercise(draft, squat)));

      yield* store.clearActiveDraft;
      assert.deepStrictEqual(yield* store.loadActiveDraft, Option.none());
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("survives the update from the first version of the storage", () =>
    Effect.gen(function* () {
      const db = phoneDatabase();
      const open = layerSqlite(Effect.succeed({ ...db, closeAsync: async () => undefined }));

      const both = addSet(addExercise(draft, squat), 0);

      yield* TrainingLocalStore.use((store) => store.saveActiveDraft(both)).pipe(
        Effect.provide(open),
      );
      yield* Effect.promise(() =>
        db.execAsync(`
          UPDATE active_workout_draft SET draft_json = json_remove(draft_json,
            '$.exercises[0].key', '$.exercises[0].bodyweight',
            '$.exercises[0].targetRir', '$.exercises[0].loadPrescribed',
            '$.exercises[1].key', '$.exercises[1].bodyweight',
            '$.exercises[1].targetRir', '$.exercises[1].loadPrescribed');
          DROP TABLE training_templates_cache;
          DROP TABLE training_planned_workouts_cache;
          PRAGMA user_version = 1;
        `),
      );

      yield* Effect.gen(function* () {
        const store = yield* TrainingLocalStore;

        assert.deepStrictEqual(yield* store.loadActiveDraft, Option.some(both));
        assert.deepStrictEqual(yield* store.listTemplates, []);
      }).pipe(Effect.provide(open));
    }),
  );

  it.effect("fails with TrainingStorageError when the saved draft cannot be read", () =>
    Effect.gen(function* () {
      const db = phoneDatabase();
      const context = yield* Layer.build(layerSqlite(Effect.succeed(db)));
      const store = Context.get(context, TrainingLocalStore);

      yield* Effect.promise(() =>
        db.execAsync("INSERT INTO active_workout_draft VALUES (1, '{\"old\":true}', '')"),
      );

      const error = yield* Effect.flip(store.loadActiveDraft);

      assert.strictEqual(error._tag, "TrainingStorageError");
    }),
  );
});

describe("the plan on the phone", () => {
  const exercises = [
    TemplateExercise.make({
      exerciseId: bench.id,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 8,
      targetRir: 2,
    }),
  ];

  const templateNamed = (n: number, name: string) =>
    templateOf(`00000000-0000-4000-9000-00000000000${n}`, {
      name: TemplateName.make(name),
      exercises,
    });

  const workoutOn = (n: number, day: string) =>
    plannedWorkoutOf(`00000000-0000-4000-b000-00000000000${n}`, {
      day: Day.make(day),
      title: `Trening ${n}`,
      exercises: exercises.map((exercise) => ({ ...exercise, suggestedLoadKg: 82.5 })),
    });

  it.effect("gives the Templates back in the order of the api and forgets removed ones", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;
      const lower = templateNamed(1, "Nogi");
      const upper = templateNamed(2, "Góra");

      yield* store.replaceTemplates([upper, lower]);
      assert.deepStrictEqual(yield* store.listTemplates, [upper, lower]);

      yield* store.replaceTemplates([lower]);
      assert.deepStrictEqual(yield* store.listTemplates, [lower]);
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("replaces the Planned Workouts of one range and leaves the others", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;
      const november = workoutOn(1, "2026-11-30");
      const first = workoutOn(2, "2026-12-07");
      const second = workoutOn(3, "2026-12-07");
      const moved = workoutOn(1, "2026-12-08");
      const monthStart = Day.make("2026-12-01");
      const monthEnd = Day.make("2026-12-31");

      yield* store.replacePlannedWorkouts(november.day, november.day, [november]);
      yield* store.replacePlannedWorkouts(monthStart, monthEnd, [second, first]);

      assert.deepStrictEqual(yield* store.listPlannedWorkouts(november.day, monthEnd), [
        november,
        second,
        first,
      ]);

      yield* store.replacePlannedWorkouts(monthStart, monthEnd, [first, moved]);

      assert.deepStrictEqual(yield* store.listPlannedWorkouts(november.day, monthEnd), [
        first,
        moved,
      ]);
    }).pipe(Effect.provide(layerMemory)),
  );
});

describe("the queue of Strength Sessions", () => {
  it.effect("keeps them in order with the last error until each is settled", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;

      const session = {
        day: today,
        startedAt: at("2026-12-06T07:00:00.000Z"),
        endedAt: at("2026-12-06T08:00:00.000Z"),
        exercises: [{ exerciseId: bench.id, sets: [{ load: 80, reps: 8, rir: 1.5 }] }],
      };

      const later = { ...session, startedAt: at("2026-12-06T07:30:00.000Z") };

      yield* store.enqueueSessionWrite(session);
      yield* store.enqueueSessionWrite(later);

      const [first, second] = yield* store.listPendingSessionWrites;

      assert.deepStrictEqual(first?.session, session);
      assert.deepStrictEqual(second?.session, later);
      assert.deepStrictEqual(first?.lastError, Option.none());

      yield* store.recordPendingSessionWriteError(second!.seq, "ExerciseNotFoundError");
      yield* store.removePendingSessionWrite(first!.seq);

      assert.deepStrictEqual(
        (yield* store.listPendingSessionWrites).map(({ seq, lastError }) => [seq, lastError]),
        [[second!.seq, Option.some("ExerciseNotFoundError")]],
      );
    }).pipe(Effect.provide(layerMemory)),
  );
});
