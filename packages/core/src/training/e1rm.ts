import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import type { E1rmPoint, ExerciseProgression } from "@body-os/domain/training/training-load";
import { DateTime } from "effect";

const EPLEY_DIVISOR = 30;

const roundToTenth = (value: number) => Math.round(value * 10) / 10;

export const estimateE1rm = (set: Pick<LoggedSet, "load" | "reps" | "rir">): number => {
  const repsToFailure = set.reps + (set.rir ?? 0);

  return roundToTenth(
    repsToFailure === 1 ? set.load : set.load * (1 + repsToFailure / EPLEY_DIVISOR),
  );
};

export const topE1rm = (sets: ReadonlyArray<LoggedSet>): number | null => {
  const estimates = sets.flatMap((set) => (set.kind === "working" ? [estimateE1rm(set)] : []));

  return estimates.length === 0 ? null : Math.max(...estimates);
};

const chronologically = (left: StrengthSession, right: StrengthSession) =>
  left.day === right.day
    ? DateTime.toEpochMillis(left.loggedAt) - DateTime.toEpochMillis(right.loggedAt)
    : left.day.localeCompare(right.day);

export const e1rmProgression = (
  sessions: ReadonlyArray<StrengthSession>,
  catalog: ReadonlyMap<ExerciseId, Exercise>,
): ReadonlyArray<ExerciseProgression> => {
  const points = new Map<ExerciseId, Array<E1rmPoint>>();

  for (const session of sessions.toSorted(chronologically)) {
    const sessionTops = new Map<ExerciseId, number>();

    for (const { exerciseId, sets } of session.exercises) {
      const top = topE1rm(sets);

      if (top !== null) {
        sessionTops.set(exerciseId, Math.max(top, sessionTops.get(exerciseId) ?? top));
      }
    }

    for (const [exerciseId, e1rm] of sessionTops) {
      const exercisePoints = points.get(exerciseId) ?? [];

      exercisePoints.push({ strengthSessionId: session.id, day: session.day, e1rm });
      points.set(exerciseId, exercisePoints);
    }
  }

  return [...points]
    .flatMap(([exerciseId, exercisePoints]) => {
      const exercise = catalog.get(exerciseId);

      return exercise === undefined
        ? []
        : [{ exerciseId, exerciseName: exercise.name, points: exercisePoints }];
    })
    .toSorted((left, right) => left.exerciseName.localeCompare(right.exerciseName));
};
