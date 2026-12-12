import { UserId } from "@body-os/domain/identity/user";
import { Activity, ActivityId, Day, ExternalActivityId } from "@body-os/domain/telemetry/telemetry";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import {
  ExternalScheduleId,
  ExternalWorkoutId,
  PlannedWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import {
  DraftIssue,
  SessionNote,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import type { SessionExercise } from "@body-os/domain/training/strength-session";
import { TrainingSyncSettings } from "@body-os/domain/training/sync-settings";
import {
  Template,
  TemplateExercise,
  TemplateId,
  TemplateName,
} from "@body-os/domain/training/template";
import {
  WorkoutSyncUnavailableError,
  WorkoutSyncValidationError,
} from "@body-os/domain/training/training.errors";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Fiber, Layer, Option, Ref } from "effect";
import { TestClock } from "effect/testing";

import { TelemetryStore } from "../telemetry/index.ts";
import { TrainingStorageError } from "./training.errors.ts";
import { TrainingService } from "./training.service.ts";
import type { TrainingServiceApi } from "./training.service.ts";
import { TrainingStore } from "./training.store.ts";
import type {
  NewPlannedWorkoutsRecord,
  NewStrengthSessionRecord,
  StoredPlannedWorkout,
  TrainingStoreApi,
  WatchWindow,
  WorkoutSyncRecord,
} from "./training.store.ts";
import { WorkoutSyncProvider } from "./workout-sync.provider.ts";
import type { WorkoutSyncProviderApi } from "./workout-sync.provider.ts";

const alice = UserId.make("user-alice");

const squatFields = {
  id: ExerciseId.make("00000000-0000-4000-8000-000000000001"),
  name: ExerciseName.make("Przysiad ze sztangą"),
  primaryMuscleGroup: "quadriceps" as const,
  secondaryMuscleGroups: ["glutes"] as const,
  equipment: "barbell" as const,
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
};

const squat = new Exercise(squatFields);

const bench = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000002"),
  name: ExerciseName.make("Wyciskanie sztangi na ławce płaskiej"),
  primaryMuscleGroup: "chest",
  secondaryMuscleGroups: ["triceps"],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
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
    status: "confirmed",
    source: "manual",
    titleSnapshot: null,
    telemetryActivityId: null,
    plannedWorkoutId: null,
    perceivedExertion: null,
    draftReview: null,
    loggedAt: DateTime.makeUnsafe(loggedAt),
  });

const sessionFields = (record: NewStrengthSessionRecord) => ({
  id: StrengthSessionId.make("00000000-0000-4000-8000-0000000000c1"),
  day: record.day,
  startedAt: record.startedAt,
  endedAt: record.endedAt,
  templateId: record.templateId,
  note: record.note,
  exercises: record.exercises,
  status: "confirmed" as const,
  source: record.source,
  titleSnapshot: record.titleSnapshot,
  telemetryActivityId: null,
  plannedWorkoutId: record.plannedWorkoutId,
  perceivedExertion: record.perceivedExertion,
  draftReview: null,
  loggedAt: record.loggedAt,
});

const storedSession = (record: NewStrengthSessionRecord) =>
  new StrengthSession(sessionFields(record));

const pushLease = {
  acquirePushLease: () => Effect.succeedSome(savedAt),
  releasePushLease: () => Effect.void,
  listWorkoutsToTakeOffWatch: () => Effect.succeed([]),
};

const withStore = (
  store: Partial<TrainingStoreApi>,
  provider: Partial<WorkoutSyncProviderApi> = {},
  activities: ReadonlyArray<Activity> = [],
) =>
  TrainingService.layer.pipe(
    Layer.provide(Layer.mock(WorkoutSyncProvider)(provider)),
    Layer.provide(Layer.mock(TelemetryStore)({ listActivities: () => Effect.succeed(activities) })),
    Layer.provide(
      Layer.mock(TrainingStore)({
        listExercises: () => Effect.succeed([squat, bench]),
        findExercisesByIds: (_userId, ids) =>
          Effect.succeed([squat, bench].filter((exercise) => ids.includes(exercise.id))),
        findSyncSettings: () => Effect.succeedSome(autoPushOff),
        ...pushLease,
        ...store,
      }),
    ),
  );

const plannedWorkoutId = PlannedWorkoutId.make("00000000-0000-4000-8000-0000000000b1");

const draftId = StrengthSessionId.make("00000000-0000-4000-8000-0000000000d1");

const garminWorkoutId = ExternalWorkoutId.make("workout-1");

const garminScheduleId = ExternalScheduleId.make("schedule-1");

const plannedPush: StoredPlannedWorkout = {
  id: plannedWorkoutId,
  day: Day.make("2026-12-07"),
  title: WorkoutTitle.make("Push"),
  templateId,
  recurrenceGroupId: null,
  recurrencePattern: null,
  recurrenceUntil: null,
  status: "planned",
  adjustedForRecovery: false,
  note: null,
  exercises: pushDay.exercises,
  garminWorkoutId: null,
  garminScheduleId: null,
  syncedPayloadHash: null,
  syncStatus: "pending",
  syncError: null,
  lastSyncedAt: null,
  createdAt: savedAt,
  updatedAt: savedAt,
};

const plannedFrom = (record: NewPlannedWorkoutsRecord) =>
  record.days.map((day) => ({
    ...plannedPush,
    day,
    title: record.title,
    exercises: record.exercises,
    syncStatus: record.syncStatus,
  }));

const afterSync = (record: WorkoutSyncRecord) =>
  Effect.succeedSome({
    ...plannedPush,
    garminWorkoutId: record.garminWorkoutId,
    garminScheduleId: record.garminScheduleId,
    syncedPayloadHash: record.syncedPayloadHash,
    syncStatus: record.syncStatus,
  });

const autoPushOff = new TrainingSyncSettings({
  autoPushEnabled: false,
  horizonDays: 14,
  updatedAt: savedAt,
});

const squatLogged = (load: number, reps = 5) => ({
  exerciseId: squat.id,
  strengthSessionId: draftId,
  day: Day.make("2026-11-30"),
  sets: [{ kind: "working" as const, load, reps, rir: null }],
});

const unavailable = Effect.fail(
  new WorkoutSyncUnavailableError({ operation: "test", reason: "Garmin is down" }),
);

const refused = Effect.fail(
  new WorkoutSyncValidationError({ operation: "test", reason: "Invalid step" }),
);

const activityFields = {
  id: ActivityId.make("00000000-0000-4000-8000-0000000000e1"),
  userId: alice,
  provider: "garmin" as const,
  externalActivityId: ExternalActivityId.make("activity-1"),
  day: Day.make("2026-12-07"),
  activityType: "strength_training",
  name: "Siła",
  startedAt: DateTime.makeUnsafe("2026-12-07T17:00:00.000Z"),
  endedAt: DateTime.makeUnsafe("2026-12-07T18:00:00.000Z"),
  durationSeconds: 3600,
  distanceMeters: null,
  averageHeartRate: 120,
  maxHeartRate: 160,
  trainingLoad: 60,
  aerobicTrainingEffect: null,
  anaerobicTrainingEffect: null,
  calories: null,
  hrZone1Seconds: null,
  hrZone2Seconds: null,
  hrZone3Seconds: null,
  hrZone4Seconds: null,
  hrZone5Seconds: null,
  elevationGainMeters: null,
  averagePowerWatts: null,
  rawFitObjectKey: null,
  syncedAt: savedAt,
};

const gymActivity = new Activity(activityFields);

const watchSquat = new Exercise({
  ...squatFields,
  garminCategory: "SQUAT",
  garminExerciseName: "BARBELL_BACK_SQUAT",
});

const draftFields = {
  ...sessionFields({
    userId: alice,
    day: Day.make("2026-12-07"),
    startedAt: null,
    endedAt: null,
    templateId: null,
    plannedWorkoutId,
    titleSnapshot: null,
    source: "garmin",
    note: null,
    perceivedExertion: 6,
    exercises: [{ exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: 1 }] }],
    loggedAt: DateTime.makeUnsafe("2026-12-07T18:05:00.000Z"),
  }),
  id: draftId,
};

const draft = new StrengthSession({ ...draftFields, status: "draft" });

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
            Effect.succeedSome(
              new Exercise({
                ...record,
                id: unknownExerciseId,
                builtIn: false,
                popular: false,
                favourite: false,
                lastUsedAt: null,
              }),
            ),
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

  it.effect(
    "merges consecutive entries for the same Exercise while keeping non-consecutive entries separate across logging, updating and confirming",
    () =>
      Effect.gen(function* () {
        const training = yield* TrainingService;
        const day = Day.make("2026-12-01");

        const exercises = [
          { exerciseId: squat.id, sets: [{ kind: "warmUp" as const, load: 60, reps: 5 }] },
          { exerciseId: squat.id, sets: [{ load: 100, reps: 5, rir: 1 }] },
          { exerciseId: bench.id, sets: [{ load: 80, reps: 8 }] },
          { exerciseId: squat.id, sets: [{ load: 90, reps: 8 }] },
        ];

        const expected: ReadonlyArray<SessionExercise> = [
          {
            exerciseId: squat.id,
            sets: [
              { kind: "warmUp", load: 60, reps: 5, rir: null },
              { kind: "working", load: 100, reps: 5, rir: 1 },
            ],
          },
          { exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: null }] },
          { exerciseId: squat.id, sets: [{ kind: "working", load: 90, reps: 8, rir: null }] },
        ];

        const logged = yield* training.logStrengthSession(alice, { day, exercises });
        const updated = yield* training.updateStrengthSession(alice, draftId, { day, exercises });
        const confirmed = yield* training.confirmWorkoutDraft(alice, draftId, { exercises });

        assert.deepStrictEqual(logged.exercises, expected);
        assert.deepStrictEqual(updated.exercises, expected);
        assert.deepStrictEqual(confirmed.strengthSession.exercises, expected);
      }).pipe(
        Effect.provide(
          withStore({
            insertStrengthSession: (record) => Effect.succeed(storedSession(record)),
            replaceStrengthSession: (_id, record) =>
              Effect.succeedSome(
                new StrengthSession({
                  ...draftFields,
                  day: record.day,
                  exercises: record.exercises,
                }),
              ),
            findStrengthSession: () => Effect.succeedSome(draft),
            findPlannedWorkout: () => Effect.succeedSome(plannedPush),
            findLatestSetsBefore: () => Effect.succeed([]),
            findLatestSets: () => Effect.succeed([]),
            confirmWorkoutDraft: (_id, record) =>
              Effect.succeedSome({
                strengthSession: new StrengthSession({
                  ...draftFields,
                  exercises: record.exercises,
                }),
                stalePlannedWorkouts: 0,
              }),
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
            TemplateExercise.make({
              exerciseId: unknownExerciseId,
              targetSets: 3,
              targetRepsMin: 8,
              targetRepsMax: 12,
              targetRir: 2,
            }),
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

describe("TrainingService catalog", () => {
  const mapping = { garminCategory: "SQUAT", garminExerciseName: "GOBLET_SQUAT" };

  it.effect("refuses to map any built-in Exercise, with or without a Garmin mapping", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const mapped = yield* Effect.flip(training.updateExerciseMapping(alice, squat.id, mapping));
      const unmapped = yield* Effect.flip(training.updateExerciseMapping(alice, bench.id, mapping));

      assert.strictEqual(mapped._tag, "ExerciseAlreadyMappedError");
      assert.strictEqual(unmapped._tag, "ExerciseAlreadyMappedError");
    }).pipe(
      Effect.provide(withStore({ findExercisesByIds: () => Effect.succeed([watchSquat, bench]) })),
    ),
  );

  it.effect("fails with ExerciseNotFoundError for a mapping of an unknown Exercise", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const unknown = yield* Effect.flip(
        training.updateExerciseMapping(alice, unknownExerciseId, mapping),
      );

      assert.strictEqual(unknown._tag, "ExerciseNotFoundError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("fails for a favourite or an Exercise Alias that is not there", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const favourite = yield* Effect.flip(
        training.setExerciseFavourite(alice, unknownExerciseId, true),
      );

      const alias = yield* Effect.flip(
        training.setWatchAlias(alice, { ...mapping, exerciseId: unknownExerciseId }),
      );

      assert.strictEqual(favourite._tag, "ExerciseNotFoundError");
      assert.strictEqual(alias._tag, "ExerciseNotFoundError");
    }).pipe(Effect.provide(withStore({ setExerciseFavourite: () => Effect.succeedNone }))),
  );
});

describe("TrainingService planned workouts", () => {
  it.effect("plans a Template every week, with the next Load of each Exercise", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const planned = yield* training.createPlannedWorkout(alice, {
        day: Day.make("2026-12-07"),
        templateId,
        repeat: { pattern: "weekly", until: Day.make("2026-12-21") },
      });

      assert.deepStrictEqual(
        planned.map((workout) => workout.day),
        ["2026-12-07", "2026-12-14", "2026-12-21"],
      );
      assert.strictEqual(planned[0]?.title, "Push");
      assert.strictEqual(planned[0]?.syncStatus, "not_synced");
      assert.deepStrictEqual(
        planned[0]?.exercises.map((exercise) => exercise.suggestedLoadKg),
        [null, 102.5],
      );
    }).pipe(
      Effect.provide(
        withStore({
          findTemplate: () => Effect.succeedSome(pushDay),
          findLatestSets: () => Effect.succeed([squatLogged(100)]),
          insertPlannedWorkouts: (record) => Effect.succeed(plannedFrom(record)),
        }),
      ),
    ),
  );

  it.effect("fails with PlannedWorkoutNotFoundError when the store changes nothing", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const updated = yield* Effect.flip(
        training.updatePlannedWorkout(alice, plannedWorkoutId, {
          title: plannedPush.title,
          exercises: plannedPush.exercises,
        }),
      );

      const moved = yield* Effect.flip(
        training.reschedulePlannedWorkout(alice, plannedWorkoutId, plannedPush.day, undefined),
      );

      const removed = yield* Effect.flip(
        training.removePlannedWorkout(alice, plannedWorkoutId, undefined),
      );

      const eased = yield* Effect.flip(training.applyRecoveryAdjustment(alice, plannedWorkoutId));

      assert.deepStrictEqual(
        [updated._tag, moved._tag, removed._tag, eased._tag],
        Array.from({ length: 4 }, () => "PlannedWorkoutNotFoundError"),
      );
    }).pipe(
      Effect.provide(
        withStore({
          updatePlannedWorkouts: () => Effect.succeed([]),
          reschedulePlannedWorkouts: () => Effect.succeed([]),
          removePlannedWorkouts: () => Effect.succeed([]),
          findPlannedWorkout: () => Effect.succeedNone,
        }),
      ),
    ),
  );

  it.effect("removes a workout even when the watch cannot be reached", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      yield* training.removePlannedWorkout(alice, plannedWorkoutId, "single");
    }).pipe(
      Effect.provide(
        withStore(
          {
            removePlannedWorkouts: () =>
              Effect.succeed([{ ...plannedPush, garminWorkoutId, garminScheduleId }]),
          },
          { unscheduleWorkout: () => unavailable },
        ),
      ),
    ),
  );

  const onWatch: StoredPlannedWorkout = {
    ...plannedPush,
    garminWorkoutId,
    garminScheduleId,
    syncStatus: "dirty",
  };

  const skip = TrainingService.use((training) =>
    training.updatePlannedWorkout(alice, plannedWorkoutId, {
      title: plannedPush.title,
      exercises: plannedPush.exercises,
      status: "skipped",
    }),
  );

  const skipStore: Partial<TrainingStoreApi> = {
    findLatestSets: () => Effect.succeed([]),
    updatePlannedWorkouts: ({ status }) =>
      Effect.succeed([{ ...onWatch, status: status ?? "planned" }]),
  };

  it.effect("takes a workout off the watch when it is skipped", () =>
    Effect.gen(function* () {
      const [skipped] = yield* skip;

      assert.deepInclude(skipped, {
        status: "skipped",
        garminWorkoutId: null,
        garminScheduleId: null,
        syncStatus: "not_synced",
      });
    }).pipe(
      Effect.provide(
        withStore(
          {
            ...skipStore,
            recordWorkoutOffWatch: () =>
              Effect.succeedSome({ ...plannedPush, status: "skipped", syncStatus: "not_synced" }),
          },
          { unscheduleWorkout: () => Effect.void, deleteWorkout: () => Effect.void },
        ),
      ),
    ),
  );

  it.effect("keeps the Garmin ids of a skipped workout while the watch cannot be reached", () =>
    Effect.gen(function* () {
      const [skipped] = yield* skip;

      assert.deepInclude(skipped, { status: "skipped", garminWorkoutId, garminScheduleId });
    }).pipe(
      Effect.provide(
        withStore(skipStore, {
          unscheduleWorkout: () => Effect.void,
          deleteWorkout: () => unavailable,
        }),
      ),
    ),
  );

  it.effect("eases a workout once and keeps it when the watch cannot be reached", () =>
    Effect.gen(function* () {
      const stored = yield* Ref.make<StoredPlannedWorkout>({
        ...plannedPush,
        garminWorkoutId,
        syncStatus: "synced",
      });

      const layer = withStore(
        {
          findPlannedWorkout: () => Ref.get(stored).pipe(Effect.asSome),
          listPlannedWorkouts: () => Ref.get(stored).pipe(Effect.map((workout) => [workout])),
          findSyncSettings: () => Effect.succeedNone,
          findLatestSets: () => Effect.succeed([]),
          adjustPlannedWorkoutForRecovery: ({ exercises }) =>
            Ref.updateAndGet(stored, (workout) => ({
              ...workout,
              exercises,
              adjustedForRecovery: true,
              syncStatus: "dirty" as const,
            })).pipe(Effect.asSome),
        },
        { listCalendarWorkouts: () => unavailable },
      );

      yield* Effect.gen(function* () {
        const training = yield* TrainingService;
        const eased = yield* training.applyRecoveryAdjustment(alice, plannedWorkoutId);
        const again = yield* training.applyRecoveryAdjustment(alice, plannedWorkoutId);

        assert.isTrue(eased.adjustedForRecovery);
        assert.strictEqual(eased.syncStatus, "dirty");
        assert.deepStrictEqual(
          eased.exercises.map((exercise) => exercise.targetSets),
          [2, 2],
        );
        assert.deepStrictEqual(again.exercises, eased.exercises);
      }).pipe(Effect.provide(layer));
    }),
  );
});

describe("TrainingService Workout Drafts", () => {
  const confirmation = {
    exercises: [{ exerciseId: squat.id, sets: [{ load: 105, reps: 5 }] }],
  };

  it.effect("confirms only a draft", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const error = yield* Effect.flip(training.confirmWorkoutDraft(alice, draftId, confirmation));

      assert.strictEqual(error._tag, "WorkoutDraftNotFoundError");
    }).pipe(
      Effect.provide(
        withStore({
          findStrengthSession: () =>
            Effect.succeedSome(sessionOn("2026-12-07", "2026-12-07T18:00:00.000Z", 1)),
        }),
      ),
    ),
  );

  it.effect("keeps the watch's exertion and tells the progress and the next Load", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const result = yield* training.confirmWorkoutDraft(alice, draftId, confirmation);

      assert.strictEqual(result.strengthSession.perceivedExertion, 6);
      assert.strictEqual(result.stalePlannedWorkouts, 2);
      assert.deepStrictEqual(result.progress, [
        {
          exerciseId: squat.id,
          e1rm: 122.5,
          previousE1rm: 116.7,
          e1rmDeltaKg: 5.8,
          nextLoadKg: 107.5,
        },
      ]);
    }).pipe(
      Effect.provide(
        withStore({
          findStrengthSession: () => Effect.succeedSome(draft),
          findPlannedWorkout: () => Effect.succeedSome(plannedPush),
          findLatestSetsBefore: () => Effect.succeed([squatLogged(100)]),
          findLatestSets: () => Effect.succeed([squatLogged(105)]),
          confirmWorkoutDraft: (_id, record) =>
            Effect.succeedSome({
              strengthSession: new StrengthSession({
                ...draftFields,
                exercises: record.exercises,
                perceivedExertion: record.perceivedExertion,
              }),
              stalePlannedWorkouts: 2,
            }),
        }),
      ),
    ),
  );
});

describe("TrainingService.syncTrainingFromWatch", () => {
  const recorded = {
    externalWorkoutId: garminWorkoutId,
    perceivedExertion: 8,
    sets: [
      {
        garminCategory: "SQUAT",
        garminExerciseName: "BARBELL_BACK_SQUAT",
        reps: 5,
        loadKg: 100,
        wktStepIndex: null,
      },
    ],
  };

  const recordedFreely = () => Effect.succeed({ ...recorded, externalWorkoutId: null });

  const run = new Activity({
    ...activityFields,
    id: ActivityId.make("00000000-0000-4000-8000-0000000000e2"),
    activityType: "running",
  });

  const importedStore: Partial<TrainingStoreApi> = {
    listExercises: () => Effect.succeed([watchSquat, bench]),
    listWatchAliases: () => Effect.succeed([]),
    listImportedActivityIds: () => Effect.succeed([]),
    findPlannedWorkoutOnWatch: () => Effect.succeedSome(plannedPush),
    insertWorkoutDraft: (record) =>
      Effect.succeedSome(
        new StrengthSession({
          ...sessionFields(record),
          status: "draft",
          telemetryActivityId: record.telemetryActivityId,
          draftReview: record.draftReview,
        }),
      ),
  };

  it.effect("turns a strength activity into a draft linked to its planned workout", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const summary = yield* training.syncTrainingFromWatch(alice, {
        day: Day.make("2026-12-08"),
      });

      const [created] = summary.drafts;

      assert.strictEqual(summary.from, "2026-12-02");
      assert.strictEqual(summary.drafts.length, 1);
      assert.strictEqual(summary.skippedActivities, 0);
      assert.strictEqual(created?.titleSnapshot, "Push");
      assert.strictEqual(created?.plannedWorkoutId, plannedWorkoutId);
      assert.strictEqual(created?.perceivedExertion, 8);
      assert.deepStrictEqual(
        created?.exercises.map((exercise) => exercise.exerciseId),
        [squat.id],
      );
      assert.deepStrictEqual(
        created?.draftReview?.issues.map((issue) => issue._tag),
        ["SkippedPlannedExercise"],
      );
    }).pipe(
      Effect.provide(
        withStore(importedStore, { readActivityStrengthData: () => Effect.succeed(recorded) }, [
          gymActivity,
          run,
        ]),
      ),
    ),
  );

  it.effect("compares an unguided activity with the only workout planned that Day", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const { drafts } = yield* training.syncTrainingFromWatch(alice, { day: gymActivity.day });

      assert.strictEqual(drafts[0]?.plannedWorkoutId, plannedWorkoutId);
      assert.deepStrictEqual(
        drafts[0]?.draftReview?.issues.map((issue) => issue._tag),
        ["SkippedPlannedExercise"],
      );
    }).pipe(
      Effect.provide(
        withStore(
          {
            ...importedStore,
            listPlannedWorkouts: (_userId, from, to) =>
              Effect.succeed(
                from === gymActivity.day && to === gymActivity.day
                  ? [{ ...plannedPush, status: "skipped" }, plannedPush]
                  : [],
              ),
          },
          { readActivityStrengthData: recordedFreely },
          [gymActivity],
        ),
      ),
    ),
  );

  it.effect("compares an unguided activity with nothing when two workouts were planned", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const { drafts } = yield* training.syncTrainingFromWatch(alice, { day: gymActivity.day });

      assert.strictEqual(drafts.length, 1);
      assert.isNull(drafts[0]?.plannedWorkoutId);
      assert.strictEqual(drafts[0]?.titleSnapshot, "Siła");
    }).pipe(
      Effect.provide(
        withStore(
          {
            ...importedStore,
            listPlannedWorkouts: () => Effect.succeed([plannedPush, plannedPush]),
          },
          { readActivityStrengthData: recordedFreely },
          [gymActivity],
        ),
      ),
    ),
  );

  it.effect("does not read an activity that already has a Strength Session", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const summary = yield* training.syncTrainingFromWatch(alice, { day: gymActivity.day });

      assert.deepStrictEqual(summary.drafts, []);
      assert.strictEqual(summary.skippedActivities, 0);
    }).pipe(
      Effect.provide(
        withStore({ listImportedActivityIds: (_userId, ids) => Effect.succeed(ids) }, {}, [
          gymActivity,
        ]),
      ),
    ),
  );

  it.effect("skips an activity the watch service refuses to describe", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const summary = yield* training.syncTrainingFromWatch(alice, { day: gymActivity.day });

      assert.strictEqual(summary.skippedActivities, 1);
    }).pipe(
      Effect.provide(
        withStore(importedStore, { readActivityStrengthData: () => refused }, [gymActivity]),
      ),
    ),
  );
});

describe("TrainingService.pushWorkoutsToWatch", () => {
  const pushStore: Partial<TrainingStoreApi> = {
    findSyncSettings: () => Effect.succeedNone,
    findLatestSets: () => Effect.succeed([squatLogged(100)]),
    listPlannedWorkouts: () =>
      Effect.succeed([
        plannedPush,
        { ...plannedPush, syncStatus: "synced" },
        { ...plannedPush, status: "completed" },
      ]),
    recordWorkoutSync: afterSync,
    recordWorkoutSyncFailure: ({ syncError }) =>
      Effect.succeedSome({ ...plannedPush, syncStatus: "failed", syncError }),
  };

  it.effect("sends only planned workouts the watch does not have yet", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const summary = yield* training.pushWorkoutsToWatch(alice, Day.make("2026-12-07"));

      assert.strictEqual(summary.to, "2026-12-20");
      assert.strictEqual(summary.pushed, 1);
      assert.strictEqual(summary.failed, 0);
      assert.strictEqual(summary.plannedWorkouts[0]?.syncStatus, "synced");
      assert.strictEqual(summary.plannedWorkouts[0]?.garminScheduleId, garminScheduleId);
    }).pipe(
      Effect.provide(
        withStore(pushStore, {
          listCalendarWorkouts: () => Effect.succeed([]),
          createWorkout: () => Effect.succeed({ externalWorkoutId: garminWorkoutId }),
          scheduleWorkout: () => Effect.succeedSome({ externalScheduleId: garminScheduleId }),
        }),
      ),
    ),
  );

  it.effect("updates a workout in place when the watch calendar has it on the right Day", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const summary = yield* training.pushWorkoutsToWatch(alice, Day.make("2026-12-07"));

      assert.strictEqual(summary.pushed, 1);
    }).pipe(
      Effect.provide(
        withStore(
          {
            ...pushStore,
            listPlannedWorkouts: () =>
              Effect.succeed([
                { ...plannedPush, garminWorkoutId, garminScheduleId, syncStatus: "dirty" },
              ]),
          },
          {
            listCalendarWorkouts: () =>
              Effect.succeed([
                {
                  externalScheduleId: garminScheduleId,
                  externalWorkoutId: garminWorkoutId,
                  title: "Push",
                  day: plannedPush.day,
                },
              ]),
            updateWorkout: () => Effect.succeed("updated"),
          },
        ),
      ),
    ),
  );

  const monday = Day.make("2026-12-07");

  const onWatch: StoredPlannedWorkout = {
    ...plannedPush,
    garminWorkoutId,
    garminScheduleId,
    syncStatus: "dirty",
  };

  const newWorkoutId = ExternalWorkoutId.make("workout-2");

  const newScheduleId = ExternalScheduleId.make("schedule-2");

  const pushWith = (
    store: Partial<TrainingStoreApi>,
    provider: Partial<WorkoutSyncProviderApi> = {},
  ) =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<ReadonlyArray<string>>([]);
      const note = (call: string) => Ref.update(calls, (all) => [...all, call]);

      const layer = withStore(
        {
          ...pushStore,
          recordWorkoutSync: (record) =>
            note(`saved ${record.garminWorkoutId} ${record.garminScheduleId}`).pipe(
              Effect.andThen(afterSync(record)),
            ),
          recordWorkoutOffWatch: (record) =>
            note(`cleared ${record.garminWorkoutId}`).pipe(Effect.as(Option.some(plannedPush))),
          ...store,
        },
        {
          listCalendarWorkouts: () => Effect.succeed([]),
          unscheduleWorkout: (_userId, id) => note(`unscheduled ${id}`),
          deleteWorkout: (_userId, id) => note(`deleted ${id}`),
          updateWorkout: (_userId, id) => note(`updated ${id}`).pipe(Effect.as("updated" as const)),
          createWorkout: () => note("created").pipe(Effect.as({ externalWorkoutId: newWorkoutId })),
          scheduleWorkout: (_userId, id) =>
            note(`scheduled ${id}`).pipe(
              Effect.as(Option.some({ externalScheduleId: newScheduleId })),
            ),
          ...provider,
        },
      );

      const summary = yield* TrainingService.use((training) =>
        training.pushWorkoutsToWatch(alice, monday),
      ).pipe(Effect.provide(layer));

      return { summary, calls: yield* Ref.get(calls) };
    });

  it.effect("takes off what should not be on the watch before sending the others", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-07T08:00:00.000Z"));

      const windows: Array<WatchWindow> = [];

      const { summary, calls } = yield* pushWith({
        listWorkoutsToTakeOffWatch: (_userId, kept) =>
          Effect.sync(() => {
            windows.push(kept);

            return [{ ...onWatch, status: "completed" as const }];
          }),
      });

      assert.strictEqual(summary.pushed, 1);
      assert.deepStrictEqual(windows, [
        { from: Day.make("2026-11-23"), to: Day.make("2026-12-20") },
      ]);
      assert.deepStrictEqual(calls, [
        "unscheduled schedule-1",
        "deleted workout-1",
        "cleared workout-1",
        "created",
        "saved workout-2 null",
        "scheduled workout-2",
        "saved workout-2 schedule-2",
      ]);
    }),
  );

  it.effect("keeps what is planned before a later Day the User sends from", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-01T08:00:00.000Z"));

      const windows: Array<WatchWindow> = [];

      yield* pushWith({
        listWorkoutsToTakeOffWatch: (_userId, kept) =>
          Effect.sync(() => {
            windows.push(kept);

            return [];
          }),
      });

      assert.deepStrictEqual(windows, [
        { from: Day.make("2026-11-17"), to: Day.make("2026-12-20") },
      ]);
    }),
  );

  it.effect("sends a new workout when the one to update was deleted in Garmin Connect", () =>
    Effect.gen(function* () {
      const { summary, calls } = yield* pushWith(
        { listPlannedWorkouts: () => Effect.succeed([onWatch]) },
        { updateWorkout: () => Effect.succeed("notFound") },
      );

      assert.strictEqual(summary.pushed, 1);
      assert.strictEqual(summary.plannedWorkouts[0]?.garminWorkoutId, newWorkoutId);
      assert.deepStrictEqual(calls, [
        "cleared workout-1",
        "created",
        "saved workout-2 null",
        "scheduled workout-2",
        "saved workout-2 schedule-2",
      ]);
    }),
  );

  it.effect("sends a new workout when the one to schedule was deleted in Garmin Connect", () =>
    Effect.gen(function* () {
      const { summary } = yield* pushWith(
        { listPlannedWorkouts: () => Effect.succeed([onWatch]) },
        {
          scheduleWorkout: (_userId, id) =>
            Effect.succeed(
              id === garminWorkoutId
                ? Option.none()
                : Option.some({ externalScheduleId: newScheduleId }),
            ),
        },
      );

      assert.deepInclude(summary.plannedWorkouts[0], {
        garminWorkoutId: newWorkoutId,
        garminScheduleId: newScheduleId,
        syncStatus: "synced",
      });
    }),
  );

  it.effect("takes over a calendar entry whose answer was lost", () =>
    Effect.gen(function* () {
      const { calls } = yield* pushWith(
        { listPlannedWorkouts: () => Effect.succeed([{ ...onWatch, garminScheduleId: null }]) },
        {
          listCalendarWorkouts: () =>
            Effect.succeed([
              {
                externalScheduleId: newScheduleId,
                externalWorkoutId: garminWorkoutId,
                title: "Push",
                day: monday,
              },
            ]),
        },
      );

      assert.deepStrictEqual(calls, ["updated workout-1", "saved workout-1 schedule-2"]);
    }),
  );

  it.effect("takes back a workout removed from the plan while Garmin was creating it", () =>
    Effect.gen(function* () {
      const { summary, calls } = yield* pushWith({ recordWorkoutSync: () => Effect.succeedNone });

      assert.deepStrictEqual(summary.plannedWorkouts, []);
      assert.deepStrictEqual(calls, ["created", "deleted workout-2"]);
    }),
  );

  it.effect("takes back a workout removed from the plan while Garmin was scheduling it", () =>
    Effect.gen(function* () {
      const { calls } = yield* pushWith({
        recordWorkoutSync: (record) =>
          record.garminScheduleId === null ? afterSync(record) : Effect.succeedNone,
      });

      assert.deepStrictEqual(calls, [
        "created",
        "scheduled workout-2",
        "unscheduled schedule-2",
        "deleted workout-2",
      ]);
    }),
  );

  it.effect("sends nothing while another push is running", () =>
    Effect.gen(function* () {
      const { summary, calls } = yield* pushWith({ acquirePushLease: () => Effect.succeedNone });

      assert.deepInclude(summary, { pushed: 0, failed: 0, plannedWorkouts: [] });
      assert.deepStrictEqual(calls, []);
    }),
  );

  it.effect("gives the lease back when the push fails", () =>
    Effect.gen(function* () {
      const released = yield* Ref.make<ReadonlyArray<DateTime.Utc>>([]);

      const error = yield* pushWith(
        {
          releasePushLease: (_userId, lockedUntil) =>
            Ref.update(released, (all) => [...all, lockedUntil]),
        },
        { listCalendarWorkouts: () => unavailable },
      ).pipe(Effect.flip);

      assert.strictEqual(error._tag, "WorkoutSyncUnavailableError");
      assert.deepStrictEqual(yield* Ref.get(released), [savedAt]);
    }),
  );

  it.effect("marks a refused workout as failed and reports why", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;
      const summary = yield* training.pushWorkoutsToWatch(alice, Day.make("2026-12-07"));

      assert.strictEqual(summary.failed, 1);
      assert.strictEqual(summary.plannedWorkouts[0]?.syncError, "Invalid step");
    }).pipe(
      Effect.provide(
        withStore(pushStore, {
          listCalendarWorkouts: () => Effect.succeed([]),
          createWorkout: () => refused,
        }),
      ),
    ),
  );

  it.effect("fails with WorkoutSyncUnavailableError when sync is not configured", () =>
    Effect.gen(function* () {
      const training = yield* TrainingService;

      const error = yield* Effect.flip(training.pushWorkoutsToWatch(alice, Day.make("2026-12-07")));

      assert.strictEqual(error._tag, "WorkoutSyncUnavailableError");
    }).pipe(
      Effect.provide(
        TrainingService.layer.pipe(
          Layer.provide(WorkoutSyncProvider.layerNotConfigured),
          Layer.provide(Layer.mock(TelemetryStore)({})),
          Layer.provide(
            Layer.mock(TrainingStore)({
              ...pushLease,
              ...pushStore,
              findExercisesByIds: () => Effect.succeed([squat, bench]),
            }),
          ),
        ),
      ),
    ),
  );
});

describe("TrainingService automatic sending", () => {
  const monday = plannedPush.day;

  const own = new Exercise({ ...squatFields, builtIn: false });

  const session = {
    day: monday,
    plannedWorkoutId,
    exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
  };

  const planWorkout = TrainingService.use((training) =>
    training.createPlannedWorkout(alice, { day: monday, templateId }),
  );

  const logSession = TrainingService.use((training) => training.logStrengthSession(alice, session));

  const write = <A, E>(use: (training: TrainingServiceApi) => Effect.Effect<A, E>) =>
    TrainingService.use(use).pipe(Effect.asVoid, Effect.orDie);

  const writes = {
    "planning a workout": write((training) =>
      training.createPlannedWorkout(alice, { day: monday, templateId }),
    ),
    "editing a workout": write((training) =>
      training.updatePlannedWorkout(alice, plannedWorkoutId, {
        title: plannedPush.title,
        exercises: plannedPush.exercises,
      }),
    ),
    "moving a workout": write((training) =>
      training.reschedulePlannedWorkout(alice, plannedWorkoutId, monday, undefined),
    ),
    "removing a workout": write((training) =>
      training.removePlannedWorkout(alice, plannedWorkoutId, undefined),
    ),
    "easing a workout": write((training) =>
      training.applyRecoveryAdjustment(alice, plannedWorkoutId),
    ),
    "logging a Strength Session": write((training) => training.logStrengthSession(alice, session)),
    "removing a Strength Session": write((training) =>
      training.removeStrengthSession(alice, draftId),
    ),
    "confirming a Workout Draft": write((training) =>
      training.confirmWorkoutDraft(alice, draftId, { exercises: session.exercises }),
    ),
    "mapping an Exercise": write((training) =>
      training.updateExerciseMapping(alice, own.id, {
        garminCategory: "SQUAT",
        garminExerciseName: "GOBLET_SQUAT",
      }),
    ),
  };

  const writing: Partial<TrainingStoreApi> = {
    findExercisesByIds: () => Effect.succeed([own, bench]),
    findTemplate: () => Effect.succeedSome(pushDay),
    findLatestSets: () => Effect.succeed([]),
    findLatestSetsBefore: () => Effect.succeed([]),
    findPlannedWorkout: () => Effect.succeedSome(plannedPush),
    findStrengthSession: () => Effect.succeedSome(draft),
    listPlannedWorkouts: () => Effect.succeed([plannedPush]),
    insertPlannedWorkouts: () => Effect.succeed([plannedPush]),
    updatePlannedWorkouts: () => Effect.succeed([plannedPush]),
    reschedulePlannedWorkouts: () => Effect.succeed([plannedPush]),
    removePlannedWorkouts: () => Effect.succeed([plannedPush]),
    adjustPlannedWorkoutForRecovery: () => Effect.succeedSome(plannedPush),
    insertStrengthSession: (record) => Effect.succeed(storedSession(record)),
    removeStrengthSession: () => Effect.succeed(true),
    confirmWorkoutDraft: () =>
      Effect.succeedSome({
        strengthSession: new StrengthSession(draftFields),
        stalePlannedWorkouts: 0,
      }),
    updateExerciseMapping: () => Effect.succeedSome(own),
    recordWorkoutSync: afterSync,
  };

  const createdAfter = (
    write: Effect.Effect<void, never, TrainingService>,
    store: Partial<TrainingStoreApi>,
    createWorkout: Effect.Effect<
      { readonly externalWorkoutId: ExternalWorkoutId },
      WorkoutSyncUnavailableError
    > = Effect.succeed({ externalWorkoutId: garminWorkoutId }),
  ) =>
    Effect.gen(function* () {
      const created = yield* Ref.make(0);

      yield* write.pipe(
        Effect.provide(
          withStore(
            { ...writing, ...store },
            {
              listCalendarWorkouts: () => Effect.succeed([]),
              createWorkout: () =>
                Ref.update(created, (count) => count + 1).pipe(Effect.andThen(createWorkout)),
              scheduleWorkout: () => Effect.succeedSome({ externalScheduleId: garminScheduleId }),
            },
          ),
        ),
      );

      return yield* Ref.get(created);
    });

  const enabled = { findSyncSettings: () => Effect.succeedNone };

  it.effect.each(Object.entries(writes))("sends the plan after %s", ([, write]) =>
    Effect.gen(function* () {
      assert.strictEqual(yield* createdAfter(write, enabled), 1);
      assert.strictEqual(yield* createdAfter(write, {}), 0);
    }),
  );

  it.effect.each(Object.entries(writes))("keeps %s when Garmin fails", ([, write]) =>
    Effect.gen(function* () {
      assert.strictEqual(yield* createdAfter(write, enabled, unavailable), 1);
      assert.strictEqual(yield* createdAfter(write, enabled, Effect.die("unexpected")), 1);
    }),
  );

  it.effect("returns the workout as it is after it was sent", () =>
    Effect.gen(function* () {
      const stored = yield* Ref.make(plannedPush);

      const [planned] = yield* planWorkout.pipe(
        Effect.provide(
          withStore(
            {
              ...writing,
              ...enabled,
              listPlannedWorkouts: () => Ref.get(stored).pipe(Effect.map((workout) => [workout])),
              recordWorkoutSync: (record) =>
                Ref.updateAndGet(stored, (workout) => ({
                  ...workout,
                  garminWorkoutId: record.garminWorkoutId,
                  garminScheduleId: record.garminScheduleId,
                  syncStatus: record.syncStatus,
                })).pipe(Effect.asSome),
            },
            {
              listCalendarWorkouts: () => Effect.succeed([]),
              createWorkout: () => Effect.succeed({ externalWorkoutId: garminWorkoutId }),
              scheduleWorkout: () => Effect.succeedSome({ externalScheduleId: garminScheduleId }),
            },
          ),
        ),
      );

      assert.deepInclude(planned, { garminWorkoutId, garminScheduleId, syncStatus: "synced" });
    }),
  );

  it.effect("stops waiting for a Garmin that does not answer", () =>
    Effect.gen(function* () {
      const logging = yield* logSession.pipe(
        Effect.provide(
          withStore({ ...writing, ...enabled }, { listCalendarWorkouts: () => Effect.never }),
        ),
        Effect.forkChild,
      );

      yield* TestClock.adjust("5 seconds");

      const logged = yield* Fiber.join(logging);

      assert.strictEqual(logged.plannedWorkoutId, plannedWorkoutId);
    }),
  );

  it.effect("does not call Garmin when nothing waits to be sent", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      yield* TrainingService.use((training) => training.autoPushToWatch(alice)).pipe(
        Effect.provide(
          withStore(
            {
              ...enabled,
              listPlannedWorkouts: () => Effect.succeed([{ ...plannedPush, syncStatus: "synced" }]),
            },
            {
              listCalendarWorkouts: () =>
                Ref.update(calls, (count) => count + 1).pipe(Effect.as([])),
            },
          ),
        ),
      );

      assert.strictEqual(yield* Ref.get(calls), 0);
    }),
  );

  it.effect("saves partial Workout Draft progress without confirming it", () =>
    Effect.gen(function* () {
      const saved = yield* Ref.make<Array<unknown>>([]);

      const updated = yield* TrainingService.use((training) =>
        training.updateWorkoutDraft(alice, draftId, {
          draftReview: {
            detectedExercises: [
              {
                position: 0,
                garminCategory: "SQUAT",
                garminExerciseName: "BARBELL_BACK_SQUAT",
                exerciseId: squat.id,
                sets: [{ kind: "working", load: 100, reps: 5, rir: null }],
              },
              {
                position: 1,
                garminCategory: null,
                garminExerciseName: null,
                exerciseId: null,
                sets: [{ kind: "working", load: 0, reps: 1, rir: null }],
              },
            ],
            issues: [
              DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
              DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 1 }),
            ],
          },
          perceivedExertion: 7,
          note: SessionNote.make("W połowie"),
        }),
      ).pipe(
        Effect.provide(
          withStore({
            findStrengthSession: () => Effect.succeedSome(draft),
            findExercisesByIds: () => Effect.succeed([squat]),
            replaceWorkoutDraft: (_id, record) =>
              Ref.update(saved, (all) => [...all, record]).pipe(
                Effect.as(
                  Option.some(
                    new StrengthSession(
                      Object.assign({}, draft, {
                        exercises: record.exercises,
                        perceivedExertion: record.perceivedExertion,
                        note: record.note,
                        draftReview: record.draftReview,
                      }),
                    ),
                  ),
                ),
              ),
          }),
        ),
      );

      assert.strictEqual(updated.status, "draft");
      assert.strictEqual(updated.perceivedExertion, 7);
      assert.strictEqual(updated.note, "W połowie");
      assert.strictEqual(updated.exercises.length, 1);
      assert.strictEqual(updated.draftReview?.issues.length, 2);
      assert.strictEqual((yield* Ref.get(saved)).length, 1);
    }),
  );
});
