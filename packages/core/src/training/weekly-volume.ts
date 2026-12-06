import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { MUSCLE_GROUPS } from "@body-os/domain/training/exercise";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { MuscleGroupVolume } from "@body-os/domain/training/training-load";

import { isWithin } from "./week.ts";
import type { Week } from "./week.ts";

const PRIMARY_SHARE = 1;

const SECONDARY_SHARE = 0.5;

export const weeklyVolume = (
  week: Week,
  sessions: ReadonlyArray<StrengthSession>,
  catalog: ReadonlyMap<ExerciseId, Exercise>,
): ReadonlyArray<MuscleGroupVolume> => {
  const volume = new Map(MUSCLE_GROUPS.map((muscleGroup) => [muscleGroup, 0]));

  for (const session of sessions) {
    if (!isWithin(week, session.day)) {
      continue;
    }

    for (const { exerciseId, sets } of session.exercises) {
      const exercise = catalog.get(exerciseId);
      const workingSets = sets.filter((set) => set.kind === "working").length;

      if (exercise === undefined || workingSets === 0) {
        continue;
      }

      volume.set(
        exercise.primaryMuscleGroup,
        (volume.get(exercise.primaryMuscleGroup) ?? 0) + workingSets * PRIMARY_SHARE,
      );

      for (const muscleGroup of exercise.secondaryMuscleGroups) {
        volume.set(muscleGroup, (volume.get(muscleGroup) ?? 0) + workingSets * SECONDARY_SHARE);
      }
    }
  }

  return MUSCLE_GROUPS.map((muscleGroup) => ({
    muscleGroup,
    workingSets: volume.get(muscleGroup) ?? 0,
  }));
};
