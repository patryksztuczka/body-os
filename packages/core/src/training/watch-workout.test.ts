import { Day } from "@body-os/domain/telemetry/day";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import {
  PlannedWorkout,
  PlannedWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { compileWatchWorkout, watchPayloadHash } from "./watch-workout.ts";

const savedAt = DateTime.makeUnsafe("2026-12-01T08:00:00.000Z");

const squat = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000001"),
  name: ExerciseName.make("Przysiad ze sztangą"),
  primaryMuscleGroup: "quadriceps",
  secondaryMuscleGroups: [],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: "SQUAT",
  garminExerciseName: "BARBELL_BACK_SQUAT",
  popular: true,
  favourite: false,
  lastUsedAt: null,
});

const workoutWith = (suggestedLoadKg: number, day = "2026-12-07") =>
  new PlannedWorkout({
    id: PlannedWorkoutId.make("00000000-0000-4000-8000-0000000000b1"),
    day: Day.make(day),
    title: WorkoutTitle.make("Nogi"),
    templateId: null,
    recurrenceGroupId: null,
    recurrencePattern: null,
    recurrenceUntil: null,
    status: "planned",
    adjustedForRecovery: false,
    note: null,
    exercises: [
      {
        exerciseId: squat.id,
        targetSets: 3,
        targetRepsMin: 5,
        targetRepsMax: 8,
        targetRir: 2,
        restSeconds: 180,
        warmUpSets: 2,
        targetLoadKg: 90,
        loadMode: "progression",
        suggestedLoadKg,
      },
    ],
    garminWorkoutId: null,
    garminScheduleId: null,
    syncStatus: "pending",
    syncError: null,
    lastSyncedAt: null,
    createdAt: savedAt,
    updatedAt: savedAt,
  });

const catalog = new Map([[squat.id, squat]]);

describe("compileWatchWorkout", () => {
  it("names the Garmin exercise and carries the suggested Load", () => {
    assert.deepStrictEqual(compileWatchWorkout(workoutWith(102.5), catalog), {
      title: WorkoutTitle.make("Nogi"),
      note: null,
      exercises: [
        {
          name: "Przysiad ze sztangą",
          garminCategory: "SQUAT",
          garminExerciseName: "BARBELL_BACK_SQUAT",
          warmUpSets: 2,
          workingSets: 3,
          repsMin: 5,
          repsMax: 8,
          loadKg: 102.5,
          restSeconds: 180,
        },
      ],
    });
  });
});

describe("watchPayloadHash", () => {
  const hashOf = (workout: PlannedWorkout) =>
    watchPayloadHash(compileWatchWorkout(workout, catalog));

  it("changes with the Load and not with the Day", () => {
    assert.strictEqual(hashOf(workoutWith(100)), hashOf(workoutWith(100, "2026-12-08")));
    assert.notStrictEqual(hashOf(workoutWith(100)), hashOf(workoutWith(102.5)));
  });
});
