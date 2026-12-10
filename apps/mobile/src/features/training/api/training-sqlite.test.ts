import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { assert, describe, it } from "@effect/vitest";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { phoneDatabase } from "../../../shared/testing/phone-database.ts";
import { addExercise, adHocSession, setSessionNote } from "../session-draft.ts";
import { bench, squat, today } from "../testing/training-in-memory.ts";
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

      yield* store.replaceExercises(catalog);
      yield* store.markExercisesUsed([benchPress.id, backSquat.id], at("2026-12-05T10:00:00.000Z"));
      yield* store.markExercisesUsed([pulldown.id], at("2026-12-06T10:00:00.000Z"));
      yield* store.markExercisesUsed([pulldown.id], at("2026-12-01T10:00:00.000Z"));

      const recent = yield* store.listRecentExercises(2);

      assert.deepStrictEqual(
        recent.map(({ id }) => id),
        [pulldown.id, backSquat.id],
      );
    }).pipe(Effect.provide(layerMemory)),
  );

  it.effect("keeps what was used when the catalog is saved again and drops what left it", () =>
    Effect.gen(function* () {
      const store = yield* TrainingLocalStore;

      yield* store.replaceExercises(catalog);
      yield* store.markExercisesUsed([pulldown.id], at("2026-12-06T10:00:00.000Z"));
      yield* store.replaceExercises([pulldown, benchPress]);

      assert.deepStrictEqual(yield* namesFor({ tab: "recent" }), [pulldown.name]);
      assert.deepStrictEqual(yield* store.listExercises, [pulldown, benchPress]);

      yield* store.saveExercises([ownLunge]);

      assert.strictEqual((yield* store.listExercises).length, 3);
    }).pipe(Effect.provide(layerMemory)),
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
