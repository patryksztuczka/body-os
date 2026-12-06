import { TrainingStore } from "@body-os/core/training";
import type { NewStrengthSessionRecord } from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { ExerciseName } from "@body-os/domain/training/exercise";
import type { Exercise } from "@body-os/domain/training/exercise";
import { SessionNote } from "@body-os/domain/training/strength-session";
import { TemplateName } from "@body-os/domain/training/template";
import type { NewTemplate } from "@body-os/domain/training/template";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { PgTestLayer } from "./testing/pg-test.ts";
import { TrainingRepository } from "./training.repository.ts";

let userCount = 0;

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
  note: null,
  loggedAt: at("2026-12-01T19:00:00.000Z"),
  ...overrides,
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
            {
              exerciseId: squat.id,
              targetSets: 3,
              targetRepsMin: 5,
              targetRepsMax: 5,
              targetRir: 1.5,
            },
            {
              exerciseId: bench.id,
              targetSets: 3,
              targetRepsMin: 6,
              targetRepsMax: 8,
              targetRir: null,
            },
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
              {
                exerciseId: row.id,
                targetSets: 4,
                targetRepsMin: 8,
                targetRepsMax: 10,
                targetRir: 2,
              },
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
              {
                exerciseId: squat.id,
                targetSets: 3,
                targetRepsMin: 5,
                targetRepsMax: 5,
                targetRir: null,
              },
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
          ["2026-11-30", "2026-12-06"],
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
              {
                exerciseId: squat.id,
                targetSets: 3,
                targetRepsMin: 5,
                targetRepsMax: 5,
                targetRir: null,
              },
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
  });
});
