import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { Template, TemplateId, TemplateName } from "@body-os/domain/training/template";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { TrainingStorageError } from "./training.errors.ts";
import { TrainingService } from "./training.service.ts";
import { TrainingStore } from "./training.store.ts";
import type { NewStrengthSessionRecord, TrainingStoreApi } from "./training.store.ts";

const alice = UserId.make("user-alice");

const squat = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000001"),
  name: ExerciseName.make("Przysiad ze sztangą"),
  primaryMuscleGroup: "quadriceps",
  secondaryMuscleGroups: ["glutes"],
  equipment: "barbell",
  builtIn: true,
});

const bench = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000002"),
  name: ExerciseName.make("Wyciskanie sztangi na ławce płaskiej"),
  primaryMuscleGroup: "chest",
  secondaryMuscleGroups: ["triceps"],
  equipment: "barbell",
  builtIn: true,
});

const unknownExerciseId = ExerciseId.make("00000000-0000-4000-8000-0000000000ff");

const templateId = TemplateId.make("00000000-0000-4000-8000-0000000000a1");

const savedAt = DateTime.makeUnsafe("2026-12-01T08:00:00.000Z");

const pushDay = new Template({
  id: templateId,
  name: TemplateName.make("Push"),
  exercises: [
    {
      exerciseId: bench.id,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 8,
      targetRir: 2,
    },
    {
      exerciseId: squat.id,
      targetSets: 3,
      targetRepsMin: 5,
      targetRepsMax: 5,
      targetRir: null,
    },
  ],
  createdAt: savedAt,
  updatedAt: savedAt,
});

const sessionOn = (day: string, loggedAt: string, index: number) =>
  new StrengthSession({
    id: StrengthSessionId.make(`00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`),
    day: Day.make(day),
    startedAt: null,
    endedAt: null,
    templateId: null,
    note: null,
    exercises: [{ exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: 1 }] }],
    loggedAt: DateTime.makeUnsafe(loggedAt),
  });

const storedSession = (record: NewStrengthSessionRecord) =>
  new StrengthSession({
    id: StrengthSessionId.make("00000000-0000-4000-8000-0000000000c1"),
    day: record.day,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    templateId: record.templateId,
    note: record.note,
    exercises: record.exercises,
    loggedAt: record.loggedAt,
  });

const withStore = (store: Partial<TrainingStoreApi>) =>
  TrainingService.layer.pipe(
    Layer.provide(
      Layer.mock(TrainingStore)({
        listExercises: () => Effect.succeed([squat, bench]),
        ...store,
      }),
    ),
  );

describe("TrainingService.createExercise", () => {
  it.effect("fails with ExerciseNameTakenError when the store keeps the name", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.createExercise(alice, {
          name: ExerciseName.make("Przysiad bułgarski"),
          primaryMuscleGroup: "quadriceps",
        }),
      );

      assert.strictEqual(error._tag, "ExerciseNameTakenError");
    }).pipe(Effect.provide(withStore({ insertExercise: () => Effect.succeedNone }))),
  );

  it.effect("stores no secondary Muscle Groups and no equipment when none are given", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const created = yield* training.createExercise(alice, {
        name: ExerciseName.make("Przysiad bułgarski"),
        primaryMuscleGroup: "quadriceps",
      });

      assert.deepStrictEqual(created.secondaryMuscleGroups, []);
      assert.isNull(created.equipment);
    }).pipe(
      Effect.provide(
        withStore({
          insertExercise: (record) =>
            Effect.succeedSome(new Exercise({ ...record, id: unknownExerciseId, builtIn: false })),
        }),
      ),
    ),
  );
});

describe("TrainingService.logStrengthSession", () => {
  it.effect("fails with ExerciseNotFoundError for an Exercise outside the catalog", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.logStrengthSession(alice, {
          day: Day.make("2026-12-01"),
          exercises: [{ exerciseId: unknownExerciseId, sets: [{ load: 50, reps: 10 }] }],
        }),
      );

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("fails with TemplateNotFoundError for a Template the User does not have", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.logStrengthSession(alice, {
          day: Day.make("2026-12-01"),
          templateId,
          exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
        }),
      );

      assert.strictEqual(error._tag, "TemplateNotFoundError");
    }).pipe(Effect.provide(withStore({ findTemplate: () => Effect.succeedNone }))),
  );

  it.effect(
    "logs a Set as a Working Set without RIR unless told otherwise, at the current time",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(Date.parse("2026-12-01T19:30:00.000Z"));
        const training = yield* TrainingService;

        const logged = yield* training.logStrengthSession(alice, {
          day: Day.make("2026-12-01"),
          exercises: [
            {
              exerciseId: squat.id,
              sets: [
                { kind: "warmUp", load: 60, reps: 8 },
                { load: 100, reps: 5, rir: 1.5 },
                { load: 100, reps: 5 },
              ],
            },
          ],
        });

        assert.deepStrictEqual(logged.exercises[0]?.sets, [
          { kind: "warmUp", load: 60, reps: 8, rir: null },
          { kind: "working", load: 100, reps: 5, rir: 1.5 },
          { kind: "working", load: 100, reps: 5, rir: null },
        ]);
        assert.strictEqual(DateTime.formatIso(logged.loggedAt), "2026-12-01T19:30:00.000Z");
        assert.isNull(logged.templateId);
      }).pipe(
        Effect.provide(
          withStore({ insertStrengthSession: (record) => Effect.succeed(storedSession(record)) }),
        ),
      ),
  );

  it.effect("surfaces a storage failure", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.logStrengthSession(alice, {
          day: Day.make("2026-12-01"),
          exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
        }),
      );

      assert.strictEqual(error._tag, "TrainingStorageError");
    }).pipe(
      Effect.provide(
        withStore({
          insertStrengthSession: () =>
            Effect.fail(
              new TrainingStorageError({ operation: "insertStrengthSession", cause: "down" }),
            ),
        }),
      ),
    ),
  );
});

describe("TrainingService Templates", () => {
  it.effect("refuses a Template with an Exercise outside the catalog", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.createTemplate(alice, {
          name: TemplateName.make("Pull"),
          exercises: [
            {
              exerciseId: unknownExerciseId,
              targetSets: 3,
              targetRepsMin: 8,
              targetRepsMax: 12,
              targetRir: 2,
            },
          ],
        }),
      );

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("fails with TemplateNotFoundError when the store replaces nothing", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(
        training.updateTemplate(alice, templateId, {
          name: pushDay.name,
          exercises: pushDay.exercises,
        }),
      );

      assert.strictEqual(error._tag, "TemplateNotFoundError");
    }).pipe(Effect.provide(withStore({ replaceTemplate: () => Effect.succeedNone }))),
  );

  it.effect("fails with TemplateNotFoundError when the store removes nothing", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(training.removeTemplate(alice, templateId));

      assert.strictEqual(error._tag, "TemplateNotFoundError");
    }).pipe(Effect.provide(withStore({ removeTemplate: () => Effect.succeed(false) }))),
  );
});

describe("TrainingService previous performance", () => {
  it.effect("fails with ExerciseNotFoundError for an Exercise outside the catalog", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(training.previousPerformance(alice, unknownExerciseId));

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("is none for an Exercise never logged", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const previous = yield* training.previousPerformance(alice, squat.id);

      assert.isTrue(Option.isNone(previous));
    }).pipe(Effect.provide(withStore({ findLatestSets: () => Effect.succeed([]) }))),
  );

  it.effect(
    "follows the Template's order, adds the top e1RM and leaves out Exercises never logged",
    () =>
      Effect.gen(function* () {
        const training = yield* TrainingService;

        const previous = yield* training.templatePreviousPerformance(alice, templateId);

        assert.deepStrictEqual(
          previous.map(({ exerciseId, topE1rm }) => ({ exerciseId, topE1rm })),
          [{ exerciseId: squat.id, topE1rm: 120 }],
        );
      }).pipe(
        Effect.provide(
          withStore({
            findTemplate: () => Effect.succeedSome(pushDay),
            findLatestSets: () =>
              Effect.succeed([
                {
                  exerciseId: squat.id,
                  strengthSessionId: StrengthSessionId.make("00000000-0000-4000-8000-0000000000c1"),
                  day: Day.make("2026-11-28"),
                  sets: [
                    { kind: "warmUp", load: 60, reps: 5, rir: null },
                    { kind: "working", load: 100, reps: 5, rir: 1 },
                  ],
                },
              ]),
          }),
        ),
      ),
  );

  it.effect("fails with TemplateNotFoundError for a Template the User does not have", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(training.templatePreviousPerformance(alice, templateId));

      assert.strictEqual(error._tag, "TemplateNotFoundError");
    }).pipe(Effect.provide(withStore({ findTemplate: () => Effect.succeedNone }))),
  );
});

describe("TrainingService.trainingLoad", () => {
  it.effect("reads 12 weeks ending with the week of today when no Day is given", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-02T10:00:00.000Z"));
      const training = yield* TrainingService;

      const load = yield* training.trainingLoad(alice, undefined);

      assert.strictEqual(load.weekStart, "2026-11-30");
      assert.strictEqual(load.weekEnd, "2026-12-06");
    }).pipe(
      Effect.provide(
        withStore({
          listStrengthSessions: (_userId, from, to) =>
            from === "2026-09-14" && to === "2026-12-06"
              ? Effect.succeed([])
              : Effect.die(`unexpected window ${from}..${to}`),
        }),
      ),
    ),
  );

  it.effect("lists the latest 10 Strength Sessions, newest first", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const load = yield* training.trainingLoad(alice, Day.make("2026-12-02"));

      assert.deepStrictEqual(
        load.recentSessions.map((session) => session.day),
        [
          "2026-12-02",
          "2026-12-01",
          "2026-11-30",
          "2026-11-29",
          "2026-11-28",
          "2026-11-27",
          "2026-11-26",
          "2026-11-25",
          "2026-11-24",
          "2026-11-23",
        ],
      );
      assert.strictEqual(load.e1rmProgression[0]?.points.length, 12);
      assert.strictEqual(
        load.weeklyVolume.find((volume) => volume.muscleGroup === "quadriceps")?.workingSets,
        3,
      );
    }).pipe(
      Effect.provide(
        withStore({
          listStrengthSessions: () =>
            Effect.succeed(
              Array.from({ length: 12 }, (_, index) => {
                const day = DateTime.formatIsoDateUtc(
                  DateTime.add(DateTime.makeUnsafe("2026-11-21T00:00:00.000Z"), { days: index }),
                );

                return sessionOn(day, `${day}T18:00:00.000Z`, index + 1);
              }),
            ),
        }),
      ),
    ),
  );
});
