import { UNKNOWN_GARMIN_CATEGORY } from "@body-os/domain/training/exercise";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { garminStepLayout } from "@body-os/domain/training/planned-workout";
import type { GarminExerciseSteps } from "@body-os/domain/training/planned-workout";
import { MAX_LOAD_KG, MAX_REPS } from "@body-os/domain/training/set";
import type { LoggedSet } from "@body-os/domain/training/set";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import type {
  DetectedExercise,
  DraftReview,
  SessionExercise,
} from "@body-os/domain/training/strength-session";
import type { TemplateExercise } from "@body-os/domain/training/template";
import type { ExerciseWatchAlias } from "@body-os/domain/training/watch-alias";

import type { WatchStrengthSet } from "./workout-sync.provider.ts";

type WatchExercise = Pick<WatchStrengthSet, "garminCategory" | "garminExerciseName">;

export type MatchWatchExercise = (reported: WatchExercise) => Exercise | undefined;

const keyOf = ({ garminCategory, garminExerciseName }: WatchExercise) =>
  `${garminCategory ?? ""}/${garminExerciseName ?? ""}`;

const isRecognised = ({ garminCategory }: WatchExercise) =>
  garminCategory !== null && garminCategory !== UNKNOWN_GARMIN_CATEGORY;

export const watchExerciseMatcher = (
  catalog: ReadonlyMap<ExerciseId, Exercise>,
  aliases: ReadonlyArray<ExerciseWatchAlias>,
): MatchWatchExercise => {
  const aliased = new Map(aliases.map((alias) => [keyOf(alias), catalog.get(alias.exerciseId)]));
  const mapped = new Map<string, Exercise>();

  for (const exercise of catalog.values()) {
    const key = keyOf(exercise);

    if (exercise.garminExerciseName !== null && (!exercise.builtIn || !mapped.has(key))) {
      mapped.set(key, exercise);
    }
  }

  return (reported) =>
    isRecognised(reported)
      ? (aliased.get(keyOf(reported)) ?? mapped.get(keyOf(reported)))
      : undefined;
};

interface PlannedOnWatch extends GarminExerciseSteps {
  readonly exercise: Exercise;
}

const plannedOnWatch = (
  planned: ReadonlyArray<TemplateExercise>,
  catalog: ReadonlyMap<ExerciseId, Exercise>,
) =>
  garminStepLayout(planned).flatMap((steps, index): ReadonlyArray<PlannedOnWatch> => {
    const target = planned[index];
    const exercise = target === undefined ? undefined : catalog.get(target.exerciseId);

    return exercise === undefined ? [] : [{ exercise, ...steps }];
  });

const plannedAtStep = (set: WatchStrengthSet, planned: ReadonlyArray<PlannedOnWatch>) => {
  const step = set.wktStepIndex;

  return step === null
    ? undefined
    : planned.find(
        ({ exercise, firstStep, afterLastStep }) =>
          firstStep <= step && step < afterLastStep && keyOf(exercise) === keyOf(set),
      );
};

const kindOf = (
  { wktStepIndex }: WatchStrengthSet,
  atStep: PlannedOnWatch | undefined,
): LoggedSet["kind"] =>
  wktStepIndex !== null && atStep !== undefined && wktStepIndex < atStep.firstWorkingStep
    ? "warmUp"
    : "working";

interface WatchGroup {
  readonly reported: WatchExercise;
  readonly atStep: PlannedOnWatch | undefined;
  readonly sets: Array<WatchStrengthSet>;
}

const inARow = (
  sets: ReadonlyArray<WatchStrengthSet>,
  planned: ReadonlyArray<PlannedOnWatch>,
): ReadonlyArray<WatchGroup> => {
  const groups: Array<WatchGroup> = [];

  for (const set of sets) {
    const last = groups.at(-1);
    const atStep = plannedAtStep(set, planned);

    if (
      last !== undefined &&
      keyOf(last.reported) === keyOf(set) &&
      (atStep === undefined || atStep === last.atStep)
    ) {
      last.sets.push(set);
    } else {
      groups.push({ reported: set, atStep, sets: [set] });
    }
  }

  return groups;
};

const plannedMatcher = (planned: ReadonlyArray<PlannedOnWatch>) => {
  const done = new Set<PlannedOnWatch>();

  return ({ reported, atStep }: WatchGroup): Exercise | undefined => {
    if (!isRecognised(reported)) {
      return undefined;
    }

    const alike = planned.filter(({ exercise }) => keyOf(exercise) === keyOf(reported));
    const match = atStep ?? alike.find((candidate) => !done.has(candidate)) ?? alike.at(-1);

    if (match !== undefined) {
      done.add(match);
    }

    return match?.exercise;
  };
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const storedLoad = (loadKg: number | null) =>
  clamp(Math.round((loadKg ?? 0) * 100) / 100, 0, MAX_LOAD_KG);

const storedReps = (reps: number | null) => clamp(Math.round(reps ?? 0), 1, MAX_REPS);

const isLoadMissing = (loadKg: number | null, exercise: Exercise | undefined) =>
  loadKg === null ? exercise?.equipment !== "bodyweight" : loadKg < 0 || loadKg > MAX_LOAD_KG;

export interface WorkoutDraftContent {
  readonly exercises: ReadonlyArray<SessionExercise>;
  readonly draftReview: DraftReview;
}

export interface WatchMatching {
  readonly catalog: ReadonlyMap<ExerciseId, Exercise>;
  readonly match: MatchWatchExercise;
}

interface ResolvedGroup {
  readonly reported: WatchExercise;
  readonly exercise: Exercise | undefined;
  readonly sets: Array<WatchStrengthSet>;
}

const resolvedInARow = (
  groups: ReadonlyArray<WatchGroup>,
  matchPlanned: (group: WatchGroup) => Exercise | undefined,
  match: MatchWatchExercise,
): ReadonlyArray<ResolvedGroup> => {
  const resolved: Array<ResolvedGroup> = [];

  for (const group of groups) {
    const exercise = matchPlanned(group) ?? match(group.reported);
    const previous = resolved.at(-1);

    if (previous !== undefined && exercise !== undefined && previous.exercise?.id === exercise.id) {
      previous.sets.push(...group.sets);
    } else {
      resolved.push({ reported: group.reported, exercise, sets: [...group.sets] });
    }
  }

  return resolved;
};

export const workoutDraftFrom = (
  sets: ReadonlyArray<WatchStrengthSet>,
  { catalog, match }: WatchMatching,
  planned: ReadonlyArray<TemplateExercise>,
): WorkoutDraftContent => {
  const onWatch = plannedOnWatch(planned, catalog);
  const matchPlanned = plannedMatcher(onWatch);
  const detectedExercises: Array<DetectedExercise> = [];
  const exercises: Array<SessionExercise> = [];
  const issues: Array<DraftIssue> = [];

  for (const [position, group] of resolvedInARow(
    inARow(sets, onWatch),
    matchPlanned,
    match,
  ).entries()) {
    const { exercise } = group;

    if (exercise === undefined) {
      issues.push(DraftIssue.cases.UnmatchedExercise.make({ position }));
    }

    const logged = group.sets.map((set, index): LoggedSet => {
      const setNumber = index + 1;
      const reps = storedReps(set.reps);

      if (isLoadMissing(set.loadKg, exercise)) {
        issues.push(DraftIssue.cases.MissingLoad.make({ position, setNumber }));
      }

      if (reps !== set.reps) {
        issues.push(DraftIssue.cases.MissingReps.make({ position, setNumber }));
      }

      return {
        kind: kindOf(set, plannedAtStep(set, onWatch)),
        load: storedLoad(set.loadKg),
        reps,
        rir: null,
      };
    });

    detectedExercises.push({
      position,
      garminCategory: group.reported.garminCategory,
      garminExerciseName: group.reported.garminExerciseName,
      exerciseId: exercise?.id ?? null,
      sets: logged,
    });

    if (exercise !== undefined) {
      exercises.push({ exerciseId: exercise.id, sets: logged });
    }
  }

  const done = new Set(exercises.map((exercise) => exercise.exerciseId));

  for (const exerciseId of new Set(planned.map((exercise) => exercise.exerciseId))) {
    if (!done.has(exerciseId)) {
      issues.push(DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId }));
    }
  }

  return { exercises, draftReview: { detectedExercises, issues } };
};
