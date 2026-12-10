import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { SessionExercise } from "@body-os/domain/training/strength-session";
import type { TemplateExercise } from "@body-os/domain/training/template";
import type { ExerciseProgress } from "@body-os/domain/training/training-load";

import { topE1rm } from "./e1rm.ts";
import { suggestNextLoadKg } from "./progression.ts";
import type { LatestSets } from "./training.store.ts";

export interface ProgressInput {
  readonly performed: ReadonlyArray<SessionExercise>;
  readonly before: ReadonlyMap<ExerciseId, LatestSets>;
  readonly latest: ReadonlyMap<ExerciseId, LatestSets>;
  readonly targets: ReadonlyArray<TemplateExercise>;
  readonly catalog: ReadonlyMap<ExerciseId, Exercise>;
}

const roundToTenth = (value: number) => Math.round(value * 10) / 10;

export const exerciseProgress = ({
  performed,
  before,
  latest,
  targets,
  catalog,
}: ProgressInput): ReadonlyArray<ExerciseProgress> =>
  [...new Set(performed.map((exercise) => exercise.exerciseId))].map((exerciseId) => {
    const sets = performed.flatMap((exercise) =>
      exercise.exerciseId === exerciseId ? exercise.sets : [],
    );

    const e1rm = topE1rm(sets);
    const previousE1rm = topE1rm(before.get(exerciseId)?.sets ?? []);
    const target = targets.find((planned) => planned.exerciseId === exerciseId);

    return {
      exerciseId,
      e1rm,
      previousE1rm,
      e1rmDeltaKg:
        e1rm === null || previousE1rm === null ? null : roundToTenth(e1rm - previousE1rm),
      nextLoadKg:
        target === undefined
          ? null
          : suggestNextLoadKg({
              ...target,
              previousSets: latest.get(exerciseId)?.sets ?? sets,
              equipment: catalog.get(exerciseId)?.equipment ?? null,
            }),
    };
  });
