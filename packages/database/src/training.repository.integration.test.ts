import { TrainingStore } from "@body-os/core/training";
import type {
  DraftConfirmationRecord,
  ExerciseMappingRecord,
  NewPlannedWorkoutsRecord,
  NewStrengthSessionRecord,
  NewWorkoutDraftRecord,
  StoredPlannedWorkout,
} from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { ActivityId, Day } from "@body-os/domain/telemetry/telemetry";
import { ExerciseName } from "@body-os/domain/training/exercise";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import {
  ExternalScheduleId,
  ExternalWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import { DraftIssue, SessionNote } from "@body-os/domain/training/strength-session";
import type { SessionExercise } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import type { NewTemplate } from "@body-os/domain/training/template";
import { assert, describe, layer } from "@effect/vitest";
import { Array as Arr, DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { PgTestLayer } from "./testing/pg-test.ts";
import { TrainingRepository } from "./training.repository.ts";

const ORIGINAL_EXERCISES = [
  "Przysiad ze sztangą",
  "Martwy ciąg",
  "Martwy ciąg rumuński",
  "Wyciskanie sztangi na ławce płaskiej",
  "Wyciskanie hantli na ławce skośnej",
  "Wyciskanie żołnierskie",
  "Podciąganie nachwytem",
  "Wiosłowanie sztangą",
  "Wiosłowanie hantlem",
  "Ściąganie drążka wyciągu górnego",
  "Hip thrust",
  "Wykroki z hantlami",
  "Wypychanie nogami na suwnicy",
  "Prostowanie nóg na maszynie",
  "Uginanie nóg na maszynie",
  "Wspięcia na palce",
  "Uginanie ramion ze sztangą",
  "Prostowanie ramion na wyciągu",
  "Wznosy hantli bokiem",
  "Face pull",
  "Pompki na poręczach",
  "Plank",
];

let userCount = 0;

let activityCount = 0;

const newActivityId = () => {
  activityCount += 1;

  return ActivityId.make(`00000000-0000-4000-8000-${String(activityCount).padStart(12, "0")}`);
};

const newUser = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  userCount += 1;
  const id = UserId.make(`user-training-${userCount}`);

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values (${id}, ${id}, ${`${id}@example.com`}, true)
  `;

  return id;
});

const builtIn = (exercises: ReadonlyArray<Exercise>, name: string) =>
  Option.getOrThrow(Option.fromUndefinedOr(exercises.find((exercise) => exercise.name === name)));

const catalogOf = (userId: UserId) =>
  Effect.gen(function* () {
    const store = yield* TrainingStore;
    const exercises = yield* store.listExercises(userId);

    return {
      squat: builtIn(exercises, "Przysiad ze sztangą"),
      bench: builtIn(exercises, "Wyciskanie sztangi na ławce płaskiej"),
      row: builtIn(exercises, "Wiosłowanie sztangą"),
    };
  });

const mappingRecord = (userId: UserId, exercise: Exercise): ExerciseMappingRecord => ({
  userId,
  id: exercise.id,
  mapping: { garminCategory: "SQUAT", garminExerciseName: null },
  today: Day.make("2026-12-14"),
  changedAt: at("2026-12-02T08:00:00.000Z"),
});

const unmapped = { englishName: null, garminCategory: null, garminExerciseName: null };

const at = (iso: string) => DateTime.makeUnsafe(iso);

const sessionRecord = (
  userId: UserId,
  overrides: Partial<NewStrengthSessionRecord> & Pick<NewStrengthSessionRecord, "exercises">,
): NewStrengthSessionRecord => ({
  userId,
  day: Day.make("2026-12-01"),
  startedAt: null,
  endedAt: null,
  templateId: null,
  plannedWorkoutId: null,
  titleSnapshot: null,
  source: "manual",
  perceivedExertion: null,
  note: null,
  loggedAt: at("2026-12-01T19:00:00.000Z"),
  ...overrides,
});

const oneSet = (exercise: Exercise, load = 100): SessionExercise => ({
  exerciseId: exercise.id,
  sets: [{ kind: "working", load, reps: 5, rir: null }],
});

const threeByFive = (exercise: Exercise) =>
  TemplateExercise.make({
    exerciseId: exercise.id,
    targetSets: 3,
    targetRepsMin: 5,
    targetRepsMax: 5,
    targetRir: null,
  });

const plannedRecord = (
  userId: UserId,
  overrides: Partial<NewPlannedWorkoutsRecord> & Pick<NewPlannedWorkoutsRecord, "exercises">,
): NewPlannedWorkoutsRecord => ({
  userId,
  days: [Day.make("2026-12-07")],
  recurrence: null,
  title: WorkoutTitle.make("Nogi"),
  templateId: null,
  note: null,
  syncStatus: "pending",
  savedAt: at("2026-12-01T08:00:00.000Z"),
  ...overrides,
});

const weekly = {
  days: ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"].map((day) => Day.make(day)),
  recurrence: { pattern: "weekly" as const, until: Day.make("2026-12-31") },
};

const planWeekly = (userId: UserId, exercise: Exercise) =>
  Effect.gen(function* () {
    const store = yield* TrainingStore;

    const series = yield* store.insertPlannedWorkouts(
      plannedRecord(userId, { ...weekly, exercises: [threeByFive(exercise)] }),
    );

    return { series, second: Option.getOrThrow(Arr.get(series, 1)) };
  });

const december = (userId: UserId) =>
  Effect.gen(function* () {
    const store = yield* TrainingStore;

    return yield* store.listPlannedWorkouts(userId, Day.make("2026-12-01"), Day.make("2027-01-31"));
  });

const ownExercise = (userId: UserId) =>
  Effect.gen(function* () {
    const store = yield* TrainingStore;

    const inserted = yield* store.insertExercise({
      userId,
      name: ExerciseName.make("Przysiad z pauzą"),
      primaryMuscleGroup: "quadriceps",
      secondaryMuscleGroups: [],
      equipment: "barbell",
      ...unmapped,
    });

    return Option.getOrThrow(inserted);
  });

const putOnWatch = (workout: StoredPlannedWorkout, userId: UserId) =>
  Effect.gen(function* () {
    const store = yield* TrainingStore;

    const synced = yield* store.recordWorkoutSync({
      userId,
      id: workout.id,
      sentVersion: workout.updatedAt,
      garminWorkoutId: ExternalWorkoutId.make(`workout-${workout.id}`),
      garminScheduleId: ExternalScheduleId.make(`schedule-${workout.id}`),
      syncedPayloadHash: "abc",
      syncStatus: "synced",
      syncedAt: at("2026-12-01T09:00:00.000Z"),
    });

    return Option.getOrThrow(synced);
  });

const draftRecord = (
  userId: UserId,
  overrides: Partial<NewWorkoutDraftRecord> & Pick<NewWorkoutDraftRecord, "exercises">,
): NewWorkoutDraftRecord => ({
  ...sessionRecord(userId, overrides),
  source: "garmin",
  telemetryActivityId: newActivityId(),
  draftReview: { detectedExercises: [], issues: [] },
  ...overrides,
});

const confirmation = (
  userId: UserId,
  exercises: ReadonlyArray<SessionExercise>,
): DraftConfirmationRecord => ({
  userId,
  exercises,
  perceivedExertion: 8,
  note: null,
  aliases: [],
  confirmedAt: at("2026-12-07T20:00:00.000Z"),
});

const TestLayer = TrainingRepository.layer.pipe(Layer.provideMerge(PgTestLayer));

describe("TrainingRepository", () => {
  layer(TestLayer)((it) => {
    it.effect("lists the built-in Exercises with their Muscle Groups to every User", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;

        const exercises = yield* store.listExercises(userId);
        const squat = builtIn(exercises, "Przysiad ze sztangą");

        assert.isAbove(exercises.length, 10);
        assert.isTrue(squat.builtIn);
        assert.strictEqual(squat.primaryMuscleGroup, "quadriceps");
        assert.deepStrictEqual(squat.secondaryMuscleGroups, ["glutes"]);
        assert.strictEqual(squat.equipment, "barbell");
      }),
    );

    it.effect("keeps a User's own Exercise to that User", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;

        const created = yield* store.insertExercise({
          userId: alice,
          name: ExerciseName.make("Przysiad bułgarski"),
          primaryMuscleGroup: "quadriceps",
          secondaryMuscleGroups: ["glutes", "hamstrings"],
          equipment: null,
          ...unmapped,
        });

        assert.isTrue(Option.isSome(created));
        assert.deepStrictEqual(
          Option.map(created, (exercise) => [...exercise.secondaryMuscleGroups]),
          Option.some(["glutes", "hamstrings"]),
        );
        assert.isTrue(
          (yield* store.listExercises(alice)).some(
            (exercise) => exercise.name === "Przysiad bułgarski",
          ),
        );
        assert.isFalse(
          (yield* store.listExercises(bob)).some(
            (exercise) => exercise.name === "Przysiad bułgarski",
          ),
        );
      }),
    );

    it.effect("refuses a name the User or the built-in catalog already has, ignoring case", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;

        const record = {
          userId,
          name: ExerciseName.make("Wiosłowanie Pendlaya"),
          primaryMuscleGroup: "back" as const,
          secondaryMuscleGroups: [],
          equipment: "barbell" as const,
          ...unmapped,
        };

        yield* store.insertExercise(record);

        const again = yield* store.insertExercise({
          ...record,
          name: ExerciseName.make("wiosłowanie pendlaya"),
        });

        const builtInName = yield* store.insertExercise({
          ...record,
          name: ExerciseName.make("MARTWY CIĄG"),
        });

        assert.isTrue(Option.isNone(again));
        assert.isTrue(Option.isNone(builtInName));
      }),
    );

    it.effect("keeps a Template's Exercises in order and replaces them whole", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat, bench, row } = yield* catalogOf(userId);

        const template: NewTemplate = {
          name: TemplateName.make("Full body A"),
          exercises: [
            TemplateExercise.make({
              exerciseId: squat.id,
              targetSets: 3,
              targetRepsMin: 5,
              targetRepsMax: 5,
              targetRir: 1.5,
            }),
            TemplateExercise.make({
              exerciseId: bench.id,
              targetSets: 3,
              targetRepsMin: 6,
              targetRepsMax: 8,
              targetRir: null,
            }),
          ],
        };

        const created = yield* store.insertTemplate({
          userId,
          template,
          savedAt: at("2026-12-01T08:00:00.000Z"),
        });

        const replaced = yield* store.replaceTemplate(created.id, {
          userId,
          template: {
            name: TemplateName.make("Full body B"),
            exercises: [
              TemplateExercise.make({
                exerciseId: row.id,
                targetSets: 4,
                targetRepsMin: 8,
                targetRepsMax: 10,
                targetRir: 2,
              }),
            ],
          },
          savedAt: at("2026-12-02T08:00:00.000Z"),
        });

        assert.deepStrictEqual(created.exercises, template.exercises);
        assert.strictEqual(DateTime.formatIso(created.createdAt), "2026-12-01T08:00:00.000Z");
        assert.isTrue(Option.isSome(replaced));
        assert.deepStrictEqual(
          (yield* store.listTemplates(userId)).map((listed) => ({
            name: listed.name,
            exercises: listed.exercises.map((exercise) => exercise.exerciseId),
            createdAt: DateTime.formatIso(listed.createdAt),
            updatedAt: DateTime.formatIso(listed.updatedAt),
          })),
          [
            {
              name: TemplateName.make("Full body B"),
              exercises: [row.id],
              createdAt: "2026-12-01T08:00:00.000Z",
              updatedAt: "2026-12-02T08:00:00.000Z",
            },
          ],
        );
      }),
    );

    it.effect("never reads, replaces or removes another User's Template", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat } = yield* catalogOf(alice);

        const record = {
          userId: alice,
          template: {
            name: TemplateName.make("Legs"),
            exercises: [
              TemplateExercise.make({
                exerciseId: squat.id,
                targetSets: 3,
                targetRepsMin: 5,
                targetRepsMax: 5,
                targetRir: null,
              }),
            ],
          },
          savedAt: at("2026-12-01T08:00:00.000Z"),
        };

        const template = yield* store.insertTemplate(record);

        assert.isTrue(Option.isNone(yield* store.findTemplate(bob, template.id)));
        assert.isTrue(
          Option.isNone(yield* store.replaceTemplate(template.id, { ...record, userId: bob })),
        );
        assert.isFalse(yield* store.removeTemplate(bob, template.id));
        assert.isTrue(yield* store.removeTemplate(alice, template.id));
        assert.isTrue(Option.isNone(yield* store.findTemplate(alice, template.id)));
      }),
    );

    it.effect("round-trips a Strength Session with its Sets in order", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat, bench } = yield* catalogOf(userId);

        const exercises = [
          {
            exerciseId: squat.id,
            sets: [
              { kind: "warmUp" as const, load: 60, reps: 8, rir: null },
              { kind: "working" as const, load: 102.5, reps: 5, rir: 1.5 },
              { kind: "working" as const, load: 102.5, reps: 5, rir: 1 },
            ],
          },
          {
            exerciseId: bench.id,
            sets: [{ kind: "working" as const, load: 80.25, reps: 8, rir: 2 }],
          },
          {
            exerciseId: squat.id,
            sets: [{ kind: "working" as const, load: 90, reps: 10, rir: 0 }],
          },
        ];

        const session = yield* store.insertStrengthSession(
          sessionRecord(userId, {
            startedAt: at("2026-12-01T17:30:00.000Z"),
            endedAt: at("2026-12-01T18:45:00.000Z"),
            note: SessionNote.make("Dobry dzień"),
            exercises,
          }),
        );

        assert.strictEqual(session.day, "2026-12-01");
        assert.deepStrictEqual(session.exercises, exercises);
        assert.strictEqual(session.note, "Dobry dzień");
        assert.strictEqual(
          session.endedAt === null ? null : DateTime.formatIso(session.endedAt),
          "2026-12-01T18:45:00.000Z",
        );
      }),
    );

    it.effect("lists a User's Strength Sessions within the Days given, both ends included", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat } = yield* catalogOf(alice);

        const exercises = [
          {
            exerciseId: squat.id,
            sets: [{ kind: "working" as const, load: 100, reps: 5, rir: 1 }],
          },
        ];

        for (const day of ["2026-11-29", "2026-11-30", "2026-12-06", "2026-12-07"]) {
          yield* store.insertStrengthSession(
            sessionRecord(alice, { day: Day.make(day), exercises }),
          );
        }

        yield* store.insertStrengthSession(
          sessionRecord(bob, { day: Day.make("2026-12-01"), exercises }),
        );

        const sessions = yield* store.listStrengthSessions(
          alice,
          Day.make("2026-11-30"),
          Day.make("2026-12-06"),
        );

        assert.deepStrictEqual(
          sessions.map((session) => session.day),
          [Day.make("2026-11-30"), Day.make("2026-12-06")],
        );
      }),
    );

    it.effect("finds each Exercise's Sets from the latest Strength Session that has it", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat, bench, row } = yield* catalogOf(userId);

        yield* store.insertStrengthSession(
          sessionRecord(userId, {
            day: Day.make("2026-11-28"),
            exercises: [
              { exerciseId: squat.id, sets: [{ kind: "working", load: 95, reps: 5, rir: 1 }] },
              { exerciseId: bench.id, sets: [{ kind: "working", load: 75, reps: 8, rir: 2 }] },
            ],
          }),
        );

        const latest = yield* store.insertStrengthSession(
          sessionRecord(userId, {
            day: Day.make("2026-12-01"),
            exercises: [
              { exerciseId: squat.id, sets: [{ kind: "warmUp", load: 60, reps: 5, rir: null }] },
              { exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: 1 }] },
            ],
          }),
        );

        const found = yield* store.findLatestSets(userId, [squat.id, bench.id, row.id]);
        const byExercise = new Map(found.map((sets) => [sets.exerciseId, sets]));

        assert.strictEqual(found.length, 2);
        assert.strictEqual(byExercise.get(squat.id)?.strengthSessionId, latest.id);
        assert.deepStrictEqual(byExercise.get(squat.id)?.sets, [
          { kind: "warmUp", load: 60, reps: 5, rir: null },
          { kind: "working", load: 100, reps: 5, rir: 1 },
        ]);
        assert.strictEqual(byExercise.get(bench.id)?.day, "2026-11-28");
      }),
    );

    it.effect("keeps a Strength Session when its Template is removed", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);

        const template = yield* store.insertTemplate({
          userId,
          template: {
            name: TemplateName.make("Legs"),
            exercises: [
              TemplateExercise.make({
                exerciseId: squat.id,
                targetSets: 3,
                targetRepsMin: 5,
                targetRepsMax: 5,
                targetRir: null,
              }),
            ],
          },
          savedAt: at("2026-12-01T08:00:00.000Z"),
        });

        yield* store.insertStrengthSession(
          sessionRecord(userId, {
            templateId: template.id,
            exercises: [
              { exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: 1 }] },
            ],
          }),
        );
        yield* store.removeTemplate(userId, template.id);

        const [session] = yield* store.listStrengthSessions(
          userId,
          Day.make("2026-12-01"),
          Day.make("2026-12-01"),
        );

        assert.isNotNull(session);
        assert.isNull(session?.templateId);
      }),
    );

    it.effect("holds the whole Garmin catalog and keeps the 22 original Exercises in it", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const sql = yield* SqlClient.SqlClient;
        const exercises = yield* store.listExercises(yield* newUser);
        const builtIns = exercises.filter((exercise) => exercise.builtIn);
        const mapped = builtIns.filter((exercise) => exercise.garminExerciseName !== null);

        assert.strictEqual(builtIns.length, 1814);
        assert.strictEqual(new Set(builtIns.map((exercise) => exercise.id)).size, 1814);
        assert.strictEqual(
          new Set(
            mapped.map((exercise) => `${exercise.garminCategory}/${exercise.garminExerciseName}`),
          ).size,
          mapped.length,
        );
        assert.isTrue(builtIns.some((exercise) => exercise.popular));
        assert.isFalse(exercises.some((exercise) => exercise.favourite));

        for (const name of ORIGINAL_EXERCISES) {
          const exercise = builtIn(exercises, name);

          assert.strictEqual(
            exercise.garminCategory === null,
            name === "Prostowanie nóg na maszynie",
            name,
          );
        }

        assert.deepInclude(builtIn(exercises, "Przysiad ze sztangą"), {
          garminCategory: "SQUAT",
          garminExerciseName: "BARBELL_BACK_SQUAT",
        });

        const constraints = yield* sql`
          select pg_get_constraintdef("oid") as "definition" from "pg_constraint"
          where "conrelid" = '"exercises"'::regclass and "contype" = 'c'
            and pg_get_constraintdef("oid") like '%char_length(name)%'
        `;

        assert.strictEqual(constraints.length, 1);
        assert.include(String(constraints[0]?.["definition"]), "160");
      }),
    );

    it.effect("lists Exercises in the same order every time", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const first = yield* store.listExercises(userId);

        yield* store.setExerciseFavourite(userId, Option.getOrThrow(Arr.last(first)).id, true);

        const second = yield* store.listExercises(userId);

        assert.deepStrictEqual(
          second.map((exercise) => exercise.id),
          first.map((exercise) => exercise.id),
        );
      }),
    );

    it.effect("finds Exercises by every word of a query, ignoring case and diacritics", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;

        const namesFor = (query: string) =>
          store
            .listExercises(userId, { query })
            .pipe(Effect.map(Arr.map((exercise): string => exercise.name)));

        const polish = yield* namesFor("LAWCE  wyciskanie sztangi");
        const category = yield* store.listExercises(userId, { query: "bench_press" });

        assert.include(polish, "Wyciskanie sztangi na ławce płaskiej");
        assert.notInclude(polish, "Przysiad ze sztangą");
        assert.include(yield* namesFor("barbell back squat"), "Przysiad ze sztangą");
        assert.isAbove(category.length, 0);
        assert.isTrue(
          category.every((exercise) => exercise.garminCategory?.includes("BENCH_PRESS") ?? false),
        );
        assert.deepStrictEqual(yield* namesFor("%"), []);
        assert.deepStrictEqual(yield* namesFor("przysiad nieistniejący"), []);
      }),
    );

    it.effect("filters Exercises by column and lists favourites, then popular ones first", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const all = yield* store.listExercises(userId);

        const plain = Option.getOrThrow(
          Arr.findLast(all, (exercise) => !exercise.popular && exercise.equipment === "barbell"),
        );

        yield* store.setExerciseFavourite(userId, plain.id, true);

        const barbell = yield* store.listExercises(userId, { equipment: "barbell" });
        const firstOrdinary = barbell.findIndex((item) => !item.popular && !item.favourite);

        const chest = yield* store.listExercises(userId, {
          muscleGroup: "chest",
          popularOnly: true,
        });

        const favourites = yield* store.listExercises(userId, { favouritesOnly: true });
        const limited = yield* store.listExercises(userId, { limit: 3 });

        assert.strictEqual(barbell[0]?.id, plain.id);
        assert.isAbove(firstOrdinary, 1);
        assert.isTrue(barbell.slice(firstOrdinary).every((item) => !item.popular));
        assert.isTrue(barbell.every((item) => item.equipment === "barbell"));
        assert.isAbove(chest.length, 0);
        assert.isTrue(chest.every((item) => item.popular && item.primaryMuscleGroup === "chest"));
        assert.deepStrictEqual(
          favourites.map((item) => item.id),
          [plain.id],
        );
        assert.deepStrictEqual(
          limited.map((item) => item.popular || item.favourite),
          [true, true, true],
        );
        assert.strictEqual(
          (yield* store.listExercises(userId, { popularOnly: false, favouritesOnly: false }))
            .length,
          all.length,
        );
      }),
    );

    it.effect("marks an Exercise as a favourite for one User only", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat } = yield* catalogOf(alice);

        const marked = yield* store.setExerciseFavourite(alice, squat.id, true);
        const again = yield* store.setExerciseFavourite(alice, squat.id, true);

        assert.isTrue(Option.getOrThrow(marked).favourite);
        assert.isTrue(Option.getOrThrow(again).favourite);
        assert.isTrue((yield* catalogOf(alice)).squat.favourite);
        assert.isFalse((yield* catalogOf(bob)).squat.favourite);

        const unmarked = yield* store.setExerciseFavourite(alice, squat.id, false);

        assert.isFalse(Option.getOrThrow(unmarked).favourite);
      }),
    );

    it.effect("hides another User's Exercise from favourites and mapping", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;

        const own = Option.getOrThrow(
          yield* store.insertExercise({
            userId: alice,
            name: ExerciseName.make("Przysiad z pauzą"),
            primaryMuscleGroup: "quadriceps",
            secondaryMuscleGroups: [],
            equipment: "barbell",
            englishName: "Paused squat",
            garminCategory: "SQUAT",
            garminExerciseName: "BARBELL_BACK_SQUAT",
          }),
        );

        const record = mappingRecord(alice, own);

        assert.strictEqual(own.englishName, "Paused squat");
        assert.isTrue(Option.isNone(yield* store.setExerciseFavourite(bob, own.id, true)));
        assert.isTrue(
          Option.isNone(yield* store.updateExerciseMapping({ ...record, userId: bob })),
        );
        assert.deepInclude(
          Option.getOrThrow(yield* store.updateExerciseMapping(record)),
          record.mapping,
        );
      }),
    );

    it.effect("never maps a built-in Exercise, with or without a Garmin mapping", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const exercises = yield* store.listExercises(userId);
        const withoutMapping = builtIn(exercises, "Prostowanie nóg na maszynie");
        const squat = builtIn(exercises, "Przysiad ze sztangą");
        const { second } = yield* planWeekly(userId, squat);

        yield* putOnWatch(second, userId);

        for (const exercise of [withoutMapping, squat]) {
          assert.isTrue(
            Option.isNone(yield* store.updateExerciseMapping(mappingRecord(userId, exercise))),
          );
        }

        assert.sameDeepMembers(
          [...(yield* store.findExercisesByIds(userId, [withoutMapping.id, squat.id]))],
          [withoutMapping, squat],
        );
        assert.strictEqual(
          Option.getOrThrow(yield* store.findPlannedWorkout(userId, second.id)).syncStatus,
          "synced",
        );
      }),
    );

    it.effect("finds only the asked Exercises the User can see", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat } = yield* catalogOf(alice);
        const own = yield* ownExercise(alice);

        const idsFor = (userId: UserId, ids: ReadonlyArray<ExerciseId>) =>
          store
            .findExercisesByIds(userId, ids)
            .pipe(Effect.map((found) => found.map((exercise) => exercise.id)));

        assert.sameMembers(yield* idsFor(alice, [squat.id, own.id]), [squat.id, own.id]);
        assert.deepStrictEqual(yield* idsFor(bob, [squat.id, own.id]), [squat.id]);
        assert.deepStrictEqual(yield* idsFor(alice, []), []);
      }),
    );

    it.effect("marks the coming workouts with a newly mapped Exercise to be sent again", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const own = yield* ownExercise(userId);
        const { series } = yield* planWeekly(userId, own);
        const other = yield* planWeekly(userId, squat);
        const [past, today, next] = series;

        for (const workout of Arr.getSomes([
          Option.fromUndefinedOr(past),
          Option.fromUndefinedOr(today),
          Option.some(other.second),
        ])) {
          yield* putOnWatch(workout, userId);
        }

        const refused = Option.getOrThrow(Option.fromUndefinedOr(next));

        yield* store.recordWorkoutSyncFailure({
          userId,
          id: refused.id,
          sentVersion: refused.updatedAt,
          syncError: "Brak odpowiednika",
        });

        const record = mappingRecord(userId, own);

        yield* store.updateExerciseMapping(record);

        const after = yield* december(userId);

        assert.deepStrictEqual(
          series.map(({ id }) => {
            const workout = after.find((candidate) => candidate.id === id);

            return [workout?.syncStatus, workout?.syncedPayloadHash, workout?.syncError];
          }),
          [
            ["synced", "abc", null],
            ["dirty", null, null],
            ["dirty", null, null],
            ["pending", null, null],
          ],
        );
        assert.deepStrictEqual(
          after.find((workout) => workout.id === today?.id)?.updatedAt,
          record.changedAt,
        );
        assert.strictEqual(
          after.find((workout) => workout.id === other.second.id)?.syncStatus,
          "synced",
        );
      }),
    );

    it.effect("keeps one Exercise Alias per Garmin exercise, with or without a name", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat, bench } = yield* catalogOf(alice);
        const category = { garminCategory: "SQUAT", garminExerciseName: null };
        const named = { garminCategory: "SQUAT", garminExerciseName: "GOBLET_SQUAT" };

        const first = yield* store.saveWatchAlias(alice, { ...category, exerciseId: squat.id });
        const second = yield* store.saveWatchAlias(alice, { ...category, exerciseId: bench.id });

        yield* store.saveWatchAlias(alice, { ...named, exerciseId: squat.id });

        assert.strictEqual(second.id, first.id);
        assert.deepStrictEqual(
          (yield* store.listWatchAliases(alice)).map((alias) => [
            alias.garminExerciseName,
            alias.exerciseId,
          ]),
          [
            [null, bench.id],
            ["GOBLET_SQUAT", squat.id],
          ],
        );
        assert.deepStrictEqual(yield* store.listWatchAliases(bob), []);
        assert.isFalse(yield* store.removeWatchAlias(bob, first.id));
        assert.isTrue(yield* store.removeWatchAlias(alice, first.id));
        assert.strictEqual((yield* store.listWatchAliases(alice)).length, 1);
      }),
    );

    it.effect("round-trips rest, warm-up sets, target load and load mode of a Template", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat, bench } = yield* catalogOf(userId);

        const exercises = [
          {
            ...threeByFive(squat),
            restSeconds: 180,
            warmUpSets: 2,
            targetLoadKg: 102.25,
            loadMode: "fixed" as const,
          },
          threeByFive(bench),
        ];

        const created = yield* store.insertTemplate({
          userId,
          template: { name: TemplateName.make("Siła"), exercises },
          savedAt: at("2026-12-01T08:00:00.000Z"),
        });

        assert.deepStrictEqual(created.exercises, exercises);
        assert.deepStrictEqual(
          Option.map(yield* store.findTemplate(userId, created.id), (found) => found.exercises),
          Option.some(exercises),
        );
      }),
    );

    it.effect("plans a series of workouts that share one group and their Exercises", () =>
      Effect.gen(function* () {
        const userId = yield* newUser;
        const store = yield* TrainingStore;
        const { squat } = yield* catalogOf(userId);
        const { series } = yield* planWeekly(userId, squat);

        const [single] = yield* store.insertPlannedWorkouts(
          plannedRecord(userId, { exercises: [threeByFive(squat)], syncStatus: "not_synced" }),
        );

        assert.deepStrictEqual(
          series.map((workout) => workout.day),
          weekly.days,
        );
        assert.strictEqual(new Set(series.map((workout) => workout.recurrenceGroupId)).size, 1);
        assert.isNotNull(series[0]?.recurrenceGroupId);
        assert.strictEqual(series[3]?.recurrenceUntil, "2026-12-31");
        assert.deepStrictEqual(series[3]?.exercises, [threeByFive(squat)]);
        assert.isNull(single?.recurrenceGroupId);
        assert.isNull(single?.recurrencePattern);
        assert.strictEqual(single?.syncStatus, "not_synced");
      }),
    );

    it.effect("edits one workout of a series, or it and the later ones", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat, bench } = yield* catalogOf(userId);
        const { second } = yield* planWeekly(userId, squat);

        const change = {
          userId,
          id: second.id,
          scope: "single" as const,
          title: WorkoutTitle.make("Klatka"),
          note: null,
          exercises: [threeByFive(bench)],
          status: null,
          savedAt: at("2026-12-02T08:00:00.000Z"),
        };

        yield* store.updatePlannedWorkouts(change);

        assert.deepStrictEqual(
          (yield* december(userId)).map((workout) => workout.title),
          ["Nogi", "Klatka", "Nogi", "Nogi"],
        );

        yield* store.updatePlannedWorkouts({
          ...change,
          scope: "following",
          title: WorkoutTitle.make("Góra"),
          status: "skipped",
        });

        const workouts = yield* december(userId);

        assert.deepStrictEqual(
          workouts.map((workout) => [workout.title, workout.status]),
          [
            ["Nogi", "planned"],
            ["Góra", "skipped"],
            ["Góra", "planned"],
            ["Góra", "planned"],
          ],
        );
        assert.deepStrictEqual(
          workouts.map((workout) => workout.exercises.map((exercise) => exercise.exerciseId)),
          [[squat.id], [bench.id], [bench.id], [bench.id]],
        );
      }),
    );

    it.effect("leaves completed workouts of a series out of a following edit", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { series, second } = yield* planWeekly(userId, squat);

        yield* store.insertStrengthSession(
          sessionRecord(userId, {
            plannedWorkoutId: series[2]?.id ?? null,
            exercises: [oneSet(squat)],
          }),
        );

        const moved = yield* store.reschedulePlannedWorkouts({
          userId,
          id: second.id,
          day: Day.make("2026-12-15"),
          scope: "following",
          savedAt: at("2026-12-02T08:00:00.000Z"),
        });

        assert.deepStrictEqual(
          moved.map((workout) => workout.day),
          [Day.make("2026-12-15"), Day.make("2026-12-29")],
        );
      }),
    );

    it.effect("moves one workout, or shifts it and the later ones by the same days", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { second } = yield* planWeekly(userId, squat);
        const move = { userId, id: second.id, savedAt: at("2026-12-02T08:00:00.000Z") };

        yield* store.reschedulePlannedWorkouts({
          ...move,
          day: Day.make("2026-12-13"),
          scope: "single",
        });

        assert.deepStrictEqual(
          (yield* december(userId)).map((workout) => workout.day),
          ["2026-12-07", "2026-12-13", "2026-12-21", "2026-12-28"],
        );

        yield* store.reschedulePlannedWorkouts({
          ...move,
          day: Day.make("2026-12-15"),
          scope: "following",
        });

        assert.deepStrictEqual(
          (yield* december(userId)).map((workout) => [workout.day, workout.recurrenceUntil]),
          [
            [Day.make("2026-12-07"), Day.make("2026-12-31")],
            [Day.make("2026-12-15"), Day.make("2027-01-02")],
            [Day.make("2026-12-23"), Day.make("2027-01-02")],
            [Day.make("2026-12-30"), Day.make("2027-01-02")],
          ],
        );
      }),
    );

    it.effect("removes one workout, or ends the series before it", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { series, second } = yield* planWeekly(userId, squat);
        const last = Option.getOrThrow(Arr.last(series));

        yield* store.removePlannedWorkouts({ userId, id: last.id, scope: "single" });

        assert.strictEqual((yield* december(userId)).length, 3);

        const removed = yield* store.removePlannedWorkouts({
          userId,
          id: second.id,
          scope: "following",
        });

        assert.deepStrictEqual(
          removed.map((workout) => workout.day),
          [Day.make("2026-12-14"), Day.make("2026-12-21")],
        );
        assert.deepStrictEqual(
          (yield* december(userId)).map((workout) => [workout.day, workout.recurrenceUntil]),
          [[Day.make("2026-12-07"), Day.make("2026-12-13")]],
        );
      }),
    );

    it.effect("never reads or changes another User's planned workouts", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat } = yield* catalogOf(alice);
        const { second } = yield* planWeekly(alice, squat);
        const target = { userId: bob, id: second.id, scope: "following" as const };
        const savedAt = at("2026-12-02T08:00:00.000Z");

        assert.isTrue(Option.isNone(yield* store.findPlannedWorkout(bob, second.id)));
        assert.deepStrictEqual(
          yield* store.updatePlannedWorkouts({
            ...target,
            title: WorkoutTitle.make("Cudze"),
            note: null,
            exercises: [threeByFive(squat)],
            status: null,
            savedAt,
          }),
          [],
        );
        assert.deepStrictEqual(
          yield* store.reschedulePlannedWorkouts({
            ...target,
            day: Day.make("2026-12-30"),
            savedAt,
          }),
          [],
        );
        assert.deepStrictEqual(yield* store.removePlannedWorkouts(target), []);
        assert.deepStrictEqual(
          (yield* december(alice)).map((workout) => workout.title),
          ["Nogi", "Nogi", "Nogi", "Nogi"],
        );
      }),
    );

    it.effect("eases a planned workout for recovery once", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { second } = yield* planWeekly(userId, squat);

        yield* putOnWatch(second, userId);

        const record = {
          userId,
          id: second.id,
          exercises: [{ ...threeByFive(squat), targetSets: 2 }],
          savedAt: at("2026-12-14T08:00:00.000Z"),
        };

        const eased = Option.getOrThrow(yield* store.adjustPlannedWorkoutForRecovery(record));

        assert.isTrue(eased.adjustedForRecovery);
        assert.strictEqual(eased.exercises[0]?.targetSets, 2);
        assert.strictEqual(eased.syncStatus, "dirty");
        assert.isTrue(Option.isNone(yield* store.adjustPlannedWorkoutForRecovery(record)));
      }),
    );

    it.effect("records what is on the watch, and keeps a later edit waiting", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { second } = yield* planWeekly(userId, squat);
        const synced = yield* putOnWatch(second, userId);

        assert.strictEqual(synced.syncStatus, "synced");
        assert.strictEqual(synced.syncedPayloadHash, "abc");
        assert.isNotNull(synced.lastSyncedAt);
        assert.deepStrictEqual(
          Option.map(
            yield* store.findPlannedWorkoutOnWatch(
              userId,
              ExternalWorkoutId.make(`workout-${second.id}`),
            ),
            (found) => found.id,
          ),
          Option.some(second.id),
        );

        const movedAt = at("2026-12-02T08:00:00.000Z");

        yield* store.reschedulePlannedWorkouts({
          userId,
          id: second.id,
          day: Day.make("2026-12-15"),
          scope: "single",
          savedAt: movedAt,
        });

        assert.strictEqual((yield* putOnWatch(second, userId)).syncStatus, "dirty");

        const failure = { userId, id: second.id, syncError: "Invalid step" };

        const late = Option.getOrThrow(
          yield* store.recordWorkoutSyncFailure({ ...failure, sentVersion: second.updatedAt }),
        );

        assert.strictEqual(late.syncStatus, "dirty");
        assert.isNull(late.syncError);

        const failed = Option.getOrThrow(
          yield* store.recordWorkoutSyncFailure({ ...failure, sentVersion: movedAt }),
        );

        assert.strictEqual(failed.syncStatus, "failed");
        assert.strictEqual(failed.syncError, "Invalid step");
        assert.isNotNull(failed.garminWorkoutId);
      }),
    );

    it.effect("forgets the Garmin copy of a workout only while it is the one removed", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const stranger = yield* newUser;
        const { squat } = yield* catalogOf(userId);

        const [planned] = yield* store.insertPlannedWorkouts(
          plannedRecord(userId, { exercises: [threeByFive(squat)] }),
        );

        const workout = yield* putOnWatch(
          Option.getOrThrow(Option.fromUndefinedOr(planned)),
          userId,
        );

        const { id, garminWorkoutId } = workout;

        const replaced = yield* store.recordWorkoutOffWatch({
          userId,
          id,
          garminWorkoutId: ExternalWorkoutId.make("another-workout"),
        });

        const foreign = yield* store.recordWorkoutOffWatch({
          userId: stranger,
          id,
          garminWorkoutId,
        });

        assert.strictEqual(Option.getOrThrow(replaced).garminWorkoutId, garminWorkoutId);
        assert.isTrue(Option.isNone(foreign));

        const cleared = yield* store.recordWorkoutOffWatch({ userId, id, garminWorkoutId });

        assert.isNotNull(garminWorkoutId);
        assert.deepInclude(Option.getOrThrow(cleared), {
          garminWorkoutId: null,
          garminScheduleId: null,
          syncedPayloadHash: null,
          syncStatus: "pending",
        });
      }),
    );

    it.effect("finds what should leave the watch: done workouts and those outside the window", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const stranger = yield* newUser;
        const { squat, bench } = yield* catalogOf(userId);
        const { series } = yield* planWeekly(userId, squat);
        const [past, done, kept, later] = series;
        const window = { from: Day.make("2026-12-10"), to: Day.make("2026-12-22") };

        assert.deepStrictEqual(yield* store.listWorkoutsToTakeOffWatch(userId, window), []);

        yield* Effect.forEach(series, (workout) => putOnWatch(workout, userId));

        yield* store.insertStrengthSession(
          sessionRecord(userId, {
            plannedWorkoutId: done?.id ?? null,
            exercises: [oneSet(bench)],
          }),
        );

        const leaving = yield* store.listWorkoutsToTakeOffWatch(userId, window);

        assert.sameMembers(
          leaving.map((workout) => workout.id),
          Arr.map([past, done, later], (workout) =>
            Option.getOrThrow(Option.fromUndefinedOr(workout)),
          ).map((workout) => workout.id),
        );
        assert.deepStrictEqual(yield* store.listWorkoutsToTakeOffWatch(stranger, window), []);

        yield* Effect.forEach(leaving, ({ id, garminWorkoutId }) =>
          store.recordWorkoutOffWatch({ userId, id, garminWorkoutId }),
        );

        const after = yield* december(userId);

        assert.deepStrictEqual(
          [past, done, kept, later].map(
            (workout) => after.find((candidate) => candidate.id === workout?.id)?.syncStatus,
          ),
          ["pending", "not_synced", "synced", "pending"],
        );
        assert.deepStrictEqual(yield* store.listWorkoutsToTakeOffWatch(userId, window), []);
      }),
    );

    it.effect("gives the push lease to one caller per User until it is released", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const other = yield* newUser;
        const acquire = store.acquirePushLease(userId, 60_000);

        const held = Arr.getSomes(
          yield* Effect.all([acquire, acquire, acquire, acquire], { concurrency: "unbounded" }),
        );

        assert.strictEqual(held.length, 1);
        assert.isTrue(Option.isSome(yield* store.acquirePushLease(other, 60_000)));

        yield* Effect.forEach(held, (lockedUntil) => store.releasePushLease(userId, lockedUntil));

        assert.isTrue(Option.isSome(yield* acquire));
      }),
    );

    it.effect("hands over an expired push lease, which its old holder cannot release", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const expired = Option.getOrThrow(yield* store.acquirePushLease(userId, -1000));

        assert.isTrue(Option.isSome(yield* store.acquirePushLease(userId, 60_000)));

        yield* store.releasePushLease(userId, expired);

        assert.isTrue(Option.isNone(yield* store.acquirePushLease(userId, 60_000)));
      }),
    );

    it.effect("keeps default sync settings for a User who only has a push lease", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;

        yield* store.acquirePushLease(userId, 60_000);

        assert.deepInclude(Option.getOrThrow(yield* store.findSyncSettings(userId)), {
          autoPushEnabled: true,
          horizonDays: 14,
          updatedAt: null,
        });

        const savedAt = at("2026-12-02T08:00:00.000Z");

        yield* store.saveSyncSettings(userId, { autoPushEnabled: false, horizonDays: 7 }, savedAt);

        assert.isTrue(Option.isNone(yield* store.acquirePushLease(userId, 60_000)));
        assert.deepInclude(Option.getOrThrow(yield* store.findSyncSettings(userId)), {
          autoPushEnabled: false,
          horizonDays: 7,
        });
      }),
    );

    it.effect("saves sync settings and holds or releases the workouts waiting to be sent", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const savedAt = at("2026-12-02T08:00:00.000Z");

        yield* planWeekly(userId, squat);

        assert.isTrue(Option.isNone(yield* store.findSyncSettings(userId)));

        yield* store.saveSyncSettings(userId, { autoPushEnabled: false, horizonDays: 7 }, savedAt);

        assert.deepInclude(Option.getOrThrow(yield* store.findSyncSettings(userId)), {
          autoPushEnabled: false,
          horizonDays: 7,
        });
        assert.isTrue(
          (yield* december(userId)).every((workout) => workout.syncStatus === "not_synced"),
        );

        yield* store.saveSyncSettings(userId, { autoPushEnabled: true, horizonDays: 7 }, savedAt);

        assert.isTrue(
          (yield* december(userId)).every((workout) => workout.syncStatus === "pending"),
        );
      }),
    );

    it.effect("completes the planned workout a Strength Session was done for, and back", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const { second } = yield* planWeekly(userId, squat);

        const session = yield* store.insertStrengthSession(
          sessionRecord(userId, {
            plannedWorkoutId: second.id,
            titleSnapshot: second.title,
            source: "mcp",
            perceivedExertion: 7,
            exercises: [oneSet(squat)],
          }),
        );

        assert.deepInclude(session, {
          plannedWorkoutId: second.id,
          titleSnapshot: second.title,
          source: "mcp",
          status: "confirmed",
          perceivedExertion: 7,
          draftReview: null,
        });

        const statusNow = store
          .findPlannedWorkout(userId, second.id)
          .pipe(Effect.map((found) => Option.getOrThrow(found).status));

        assert.strictEqual(yield* statusNow, "completed");
        assert.isTrue(
          yield* store.removeStrengthSession(userId, session.id, at("2026-12-15T08:00:00.000Z")),
        );
        assert.strictEqual(yield* statusNow, "planned");
      }),
    );

    it.effect("reads, replaces and removes a Strength Session of its own User only", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;
        const { squat, bench } = yield* catalogOf(alice);
        const savedAt = at("2026-12-02T08:00:00.000Z");

        const session = yield* store.insertStrengthSession(
          sessionRecord(alice, { exercises: [oneSet(squat)] }),
        );

        const change = {
          userId: alice,
          day: Day.make("2026-12-02"),
          startedAt: null,
          endedAt: null,
          note: SessionNote.make("Poprawione"),
          perceivedExertion: 9,
          exercises: [oneSet(bench, 80), oneSet(squat, 105)],
          savedAt,
        };

        assert.isTrue(Option.isNone(yield* store.findStrengthSession(bob, session.id)));
        assert.isTrue(
          Option.isNone(
            yield* store.replaceStrengthSession(session.id, { ...change, userId: bob }),
          ),
        );
        assert.isFalse(yield* store.removeStrengthSession(bob, session.id, savedAt));

        const replaced = Option.getOrThrow(yield* store.replaceStrengthSession(session.id, change));

        assert.deepInclude(replaced, {
          id: session.id,
          day: change.day,
          note: change.note,
          perceivedExertion: 9,
        });
        assert.deepStrictEqual(replaced.exercises, change.exercises);
        assert.isTrue(yield* store.removeStrengthSession(alice, session.id, savedAt));
        assert.isTrue(Option.isNone(yield* store.findStrengthSession(alice, session.id)));
        assert.isFalse(yield* store.removeStrengthSession(alice, session.id, savedAt));
      }),
    );

    it.effect("makes one draft per watch activity, even one with no matched Exercise", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const alice = yield* newUser;
        const bob = yield* newUser;

        const record = draftRecord(alice, {
          exercises: [],
          draftReview: {
            detectedExercises: [
              {
                position: 0,
                garminCategory: "UNKNOWN",
                garminExerciseName: null,
                exerciseId: null,
                sets: [{ kind: "working", load: 0, reps: 10, rir: null }],
              },
            ],
            issues: [
              DraftIssue.cases.UnmatchedExercise.make({ position: 0 }),
              DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 }),
            ],
          },
        });

        const draft = Option.getOrThrow(yield* store.insertWorkoutDraft(record));

        assert.strictEqual(draft.status, "draft");
        assert.strictEqual(draft.source, "garmin");
        assert.deepStrictEqual(draft.exercises, []);
        assert.deepStrictEqual(draft.draftReview, record.draftReview);
        assert.isTrue(Option.isNone(yield* store.insertWorkoutDraft(record)));
        assert.isTrue(Option.isSome(yield* store.insertWorkoutDraft({ ...record, userId: bob })));
        assert.deepStrictEqual(
          (yield* store.listWorkoutDrafts(alice)).map((listed) => listed.id),
          [draft.id],
        );
        assert.deepStrictEqual(
          yield* store.listImportedActivityIds(alice, [
            record.telemetryActivityId,
            newActivityId(),
          ]),
          [record.telemetryActivityId],
        );
      }),
    );

    it.effect("keeps a draft out of every reading of the training until it is confirmed", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const day = Day.make("2026-12-07");
        const nextDay = Day.make("2026-12-08");

        const confirmed = yield* store.insertStrengthSession(
          sessionRecord(userId, { exercises: [oneSet(squat, 100)] }),
        );

        const draft = Option.getOrThrow(
          yield* store.insertWorkoutDraft(
            draftRecord(userId, { day, exercises: [oneSet(squat, 140)] }),
          ),
        );

        const read = Effect.gen(function* () {
          const listed = yield* store.listStrengthSessions(userId, Day.make("2026-12-01"), day);
          const latest = yield* store.findLatestSets(userId, [squat.id]);
          const before = yield* store.findLatestSetsBefore(userId, [squat.id], nextDay);

          return {
            listed: listed.map((session) => session.id),
            latest: latest.map((sets) => sets.strengthSessionId),
            before: before.map((sets) => sets.strengthSessionId),
          };
        });

        assert.deepStrictEqual(yield* read, {
          listed: [confirmed.id],
          latest: [confirmed.id],
          before: [confirmed.id],
        });
        assert.isTrue(Option.isSome(yield* store.findStrengthSession(userId, draft.id)));

        yield* store.confirmWorkoutDraft(draft.id, confirmation(userId, [oneSet(squat, 140)]));

        assert.deepStrictEqual(yield* read, {
          listed: [confirmed.id, draft.id],
          latest: [draft.id],
          before: [draft.id],
        });
        assert.deepStrictEqual(
          (yield* store.findLatestSetsBefore(userId, [squat.id], day)).map(
            (sets) => sets.strengthSessionId,
          ),
          [confirmed.id],
        );
      }),
    );

    it.effect("remembers a dismissed draft's activity and shows the draft nowhere", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const { squat } = yield* catalogOf(userId);
        const day = Day.make("2026-12-07");
        const record = draftRecord(userId, { day, exercises: [oneSet(squat, 140)] });
        const draft = Option.getOrThrow(yield* store.insertWorkoutDraft(record));
        const removedAt = at("2026-12-07T20:00:00.000Z");

        assert.isTrue(yield* store.removeStrengthSession(userId, draft.id, removedAt));

        const replaced = yield* store.replaceStrengthSession(draft.id, {
          userId,
          day,
          startedAt: null,
          endedAt: null,
          note: null,
          perceivedExertion: null,
          exercises: [oneSet(squat, 100)],
          savedAt: removedAt,
        });

        const confirmed = yield* store.confirmWorkoutDraft(
          draft.id,
          confirmation(userId, [oneSet(squat, 140)]),
        );

        assert.isTrue(Option.isNone(yield* store.findStrengthSession(userId, draft.id)));
        assert.isTrue(Option.isNone(replaced));
        assert.isTrue(Option.isNone(confirmed));
        assert.isFalse(yield* store.removeStrengthSession(userId, draft.id, removedAt));
        assert.deepStrictEqual(yield* store.listWorkoutDrafts(userId), []);
        assert.deepStrictEqual(yield* store.listStrengthSessions(userId, day, day), []);
        assert.deepStrictEqual(yield* store.findLatestSets(userId, [squat.id]), []);
        assert.deepStrictEqual(
          yield* store.findLatestSetsBefore(userId, [squat.id], Day.make("2026-12-08")),
          [],
        );
        assert.deepStrictEqual(
          yield* store.listImportedActivityIds(userId, [record.telemetryActivityId]),
          [record.telemetryActivityId],
        );
        assert.isTrue(Option.isNone(yield* store.insertWorkoutDraft(record)));
      }),
    );

    it.effect("confirms a draft once, with its corrections, aliases and planned workout", () =>
      Effect.gen(function* () {
        const store = yield* TrainingStore;
        const userId = yield* newUser;
        const stranger = yield* newUser;
        const { squat, bench } = yield* catalogOf(userId);
        const { series } = yield* planWeekly(userId, squat);

        const [first] = yield* Effect.forEach(series, (workout) => putOnWatch(workout, userId));

        const [benchDay] = yield* store.insertPlannedWorkouts(
          plannedRecord(userId, {
            days: [Day.make("2026-12-09")],
            exercises: [threeByFive(bench)],
          }),
        );

        yield* putOnWatch(Option.getOrThrow(Option.fromUndefinedOr(benchDay)), userId);

        const draft = Option.getOrThrow(
          yield* store.insertWorkoutDraft(
            draftRecord(userId, {
              day: Day.make("2026-12-07"),
              plannedWorkoutId: first?.id ?? null,
              exercises: [],
            }),
          ),
        );

        const record = {
          ...confirmation(userId, [oneSet(squat, 110)]),
          aliases: [{ garminCategory: "SQUAT", garminExerciseName: null, exerciseId: squat.id }],
        };

        assert.isTrue(
          Option.isNone(
            yield* store.confirmWorkoutDraft(draft.id, { ...record, userId: stranger }),
          ),
        );

        const result = Option.getOrThrow(yield* store.confirmWorkoutDraft(draft.id, record));

        assert.deepInclude(result.strengthSession, {
          status: "confirmed",
          source: "garmin",
          perceivedExertion: 8,
          draftReview: null,
          telemetryActivityId: draft.telemetryActivityId,
        });
        assert.deepStrictEqual(result.strengthSession.exercises, record.exercises);
        assert.strictEqual(result.stalePlannedWorkouts, 3);
        assert.deepStrictEqual(
          (yield* december(userId)).map((workout) => [workout.status, workout.syncStatus]),
          [
            ["completed", "synced"],
            ["planned", "synced"],
            ["planned", "dirty"],
            ["planned", "dirty"],
            ["planned", "dirty"],
          ],
        );
        assert.strictEqual((yield* store.listWorkoutDrafts(userId)).length, 0);
        assert.strictEqual((yield* store.listWatchAliases(userId))[0]?.exerciseId, squat.id);
        assert.isTrue(Option.isNone(yield* store.confirmWorkoutDraft(draft.id, record)));
      }),
    );

    it.effect(
      "reports each Exercise's lastUsedAt from its latest confirmed Strength Session for that User only",
      () =>
        Effect.gen(function* () {
          const store = yield* TrainingStore;
          const alice = yield* newUser;
          const bob = yield* newUser;
          const initial = yield* store.listExercises(alice);
          const squat = builtIn(initial, "Przysiad ze sztangą");
          const bench = builtIn(initial, "Wyciskanie sztangi na ławce płaskiej");
          const row = builtIn(initial, "Wiosłowanie sztangą");
          const deadlift = builtIn(initial, "Martwy ciąg");
          const plank = builtIn(initial, "Plank");

          yield* store.insertStrengthSession(
            sessionRecord(alice, {
              day: Day.make("2026-12-01"),
              startedAt: at("2026-12-01T17:30:00.000Z"),
              endedAt: at("2026-12-01T18:45:00.000Z"),
              loggedAt: at("2026-12-01T19:00:00.000Z"),
              exercises: [oneSet(squat, 100)],
            }),
          );

          yield* store.insertStrengthSession(
            sessionRecord(alice, {
              day: Day.make("2026-12-05"),
              startedAt: at("2026-12-05T17:30:00.000Z"),
              endedAt: at("2026-12-05T18:30:00.000Z"),
              loggedAt: at("2026-12-05T19:00:00.000Z"),
              exercises: [oneSet(squat, 105)],
            }),
          );

          yield* store.insertStrengthSession(
            sessionRecord(alice, {
              day: Day.make("2026-12-03"),
              startedAt: at("2026-12-03T17:00:00.000Z"),
              endedAt: null,
              loggedAt: at("2026-12-03T19:00:00.000Z"),
              exercises: [oneSet(bench, 80)],
            }),
          );

          yield* store.insertStrengthSession(
            sessionRecord(alice, {
              day: Day.make("2026-12-04"),
              startedAt: null,
              endedAt: null,
              loggedAt: at("2026-12-04T19:00:00.000Z"),
              exercises: [oneSet(row, 70)],
            }),
          );

          yield* store.insertWorkoutDraft(
            draftRecord(alice, {
              day: Day.make("2026-12-08"),
              endedAt: at("2026-12-08T18:00:00.000Z"),
              exercises: [oneSet(squat, 110), oneSet(deadlift, 140)],
            }),
          );

          const dismissed = Option.getOrThrow(
            yield* store.insertWorkoutDraft(
              draftRecord(alice, {
                day: Day.make("2026-12-09"),
                endedAt: at("2026-12-09T18:00:00.000Z"),
                exercises: [oneSet(plank, 0)],
              }),
            ),
          );

          yield* store.removeStrengthSession(alice, dismissed.id, at("2026-12-09T19:00:00.000Z"));

          yield* store.insertStrengthSession(
            sessionRecord(bob, {
              day: Day.make("2026-12-06"),
              endedAt: at("2026-12-06T18:00:00.000Z"),
              exercises: [oneSet(deadlift, 150)],
            }),
          );

          const lastUsedBy = (exercises: ReadonlyArray<Exercise>) => {
            const byId = new Map(exercises.map((exercise) => [exercise.id, exercise.lastUsedAt]));

            return (exercise: Exercise) => {
              const instant = byId.get(exercise.id) ?? null;

              return instant === null ? null : DateTime.formatIso(instant);
            };
          };

          const aliceUsed = lastUsedBy(yield* store.listExercises(alice));
          const bobUsed = lastUsedBy(yield* store.listExercises(bob));

          assert.strictEqual(aliceUsed(squat), "2026-12-05T18:30:00.000Z");
          assert.strictEqual(aliceUsed(bench), "2026-12-03T17:00:00.000Z");
          assert.strictEqual(aliceUsed(row), "2026-12-04T19:00:00.000Z");
          assert.isNull(aliceUsed(deadlift));
          assert.isNull(aliceUsed(plank));

          assert.isNull(bobUsed(squat));
          assert.isNull(bobUsed(bench));
          assert.isNull(bobUsed(row));
          assert.strictEqual(bobUsed(deadlift), "2026-12-06T18:00:00.000Z");
        }),
    );

    it.effect(
      "replaces a Workout Draft's review, note and Perceived Exertion while keeping it unconfirmed",
      () =>
        Effect.gen(function* () {
          const store = yield* TrainingStore;
          const alice = yield* newUser;
          const { squat, bench } = yield* catalogOf(alice);

          const draft = Option.getOrThrow(
            yield* store.insertWorkoutDraft(
              draftRecord(alice, {
                exercises: [],
                draftReview: {
                  detectedExercises: [
                    {
                      position: 0,
                      garminCategory: "SQUAT",
                      garminExerciseName: null,
                      exerciseId: null,
                      sets: [{ kind: "working", load: 0, reps: 5, rir: null }],
                    },
                  ],
                  issues: [
                    DraftIssue.cases.UnmatchedExercise.make({ position: 0 }),
                    DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 }),
                  ],
                },
              }),
            ),
          );

          const partialReview = {
            detectedExercises: [
              {
                position: 0,
                garminCategory: "SQUAT",
                garminExerciseName: null,
                exerciseId: squat.id,
                sets: [{ kind: "working" as const, load: 100, reps: 5, rir: 2 }],
              },
              {
                position: 1,
                garminCategory: null,
                garminExerciseName: null,
                exerciseId: null,
                sets: [{ kind: "working" as const, load: 0, reps: 1, rir: null }],
              },
            ],
            issues: [
              DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
              DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 1 }),
            ],
          };

          const updated = Option.getOrThrow(
            yield* store.replaceWorkoutDraft(draft.id, {
              userId: alice,
              exercises: [
                {
                  exerciseId: squat.id,
                  sets: [{ kind: "working", load: 100, reps: 5, rir: 2 }],
                },
              ],
              perceivedExertion: 7,
              note: SessionNote.make("Zapisane w trakcie"),
              draftReview: partialReview,
            }),
          );

          assert.strictEqual(updated.status, "draft");
          assert.strictEqual(updated.perceivedExertion, 7);
          assert.strictEqual(updated.note, "Zapisane w trakcie");
          assert.deepStrictEqual(updated.draftReview, partialReview);
          assert.deepStrictEqual(updated.exercises, [
            {
              exerciseId: squat.id,
              sets: [{ kind: "working", load: 100, reps: 5, rir: 2 }],
            },
          ]);

          const confirmed = yield* store.insertStrengthSession(
            sessionRecord(alice, { exercises: [oneSet(bench, 80)] }),
          );

          assert.isTrue(
            Option.isNone(
              yield* store.replaceWorkoutDraft(confirmed.id, {
                userId: alice,
                exercises: [],
                perceivedExertion: null,
                note: null,
                draftReview: partialReview,
              }),
            ),
          );
        }),
    );
  });
});
