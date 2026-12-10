import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { Hash } from "effect";

import type { CompiledWatchWorkout } from "./workout-sync.provider.ts";

export const compileWatchWorkout = (
  workout: PlannedWorkout,
  catalog: ReadonlyMap<ExerciseId, Exercise>,
): CompiledWatchWorkout => ({
  title: workout.title,
  note: workout.note,
  exercises: workout.exercises.flatMap((planned) => {
    const exercise = catalog.get(planned.exerciseId);

    return exercise === undefined
      ? []
      : [
          {
            name: exercise.name,
            garminCategory: exercise.garminCategory,
            garminExerciseName: exercise.garminExerciseName,
            warmUpSets: planned.warmUpSets,
            workingSets: planned.targetSets,
            repsMin: planned.targetRepsMin,
            repsMax: planned.targetRepsMax,
            loadKg: planned.suggestedLoadKg,
            restSeconds: planned.restSeconds,
          },
        ];
  }),
});

export const watchPayloadHash = (workout: CompiledWatchWorkout): string =>
  Hash.string(JSON.stringify(workout)).toString(16);
