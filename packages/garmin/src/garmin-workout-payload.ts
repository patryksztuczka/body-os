import type {
  CompiledWatchExercise,
  CompiledWatchWorkout,
  WatchStrengthActivityData,
  WatchStrengthSet,
} from "@body-os/core/training";
import {
  estimateGarminStepCount,
  ExternalWorkoutId,
  MAX_WATCH_STEPS,
} from "@body-os/domain/training/planned-workout";
import { MAX_PERCEIVED_EXERTION } from "@body-os/domain/training/strength-session";
import { WorkoutSyncValidationError } from "@body-os/domain/training/training.errors";
import { unmappedExercisesRefusal } from "@body-os/domain/training/watch-sync";
import { Result, Schema } from "effect";

const GRAMS_PER_KILOGRAM = 1000;

const RPE_POINTS_PER_EXERTION = 10;

const UNKNOWN_EXERCISE = "UNKNOWN";

const STRENGTH_TRAINING = {
  sportTypeId: 5,
  sportTypeKey: "strength_training",
  displayOrder: 5,
} as const;

const KILOGRAM = { unitId: 8, unitKey: "kilogram", factor: GRAMS_PER_KILOGRAM } as const;

const NO_TARGET = {
  workoutTargetTypeId: 1,
  workoutTargetTypeKey: "no.target",
  displayOrder: 1,
} as const;

const LAP_BUTTON = {
  conditionTypeId: 1,
  conditionTypeKey: "lap.button",
  displayOrder: 1,
  displayable: true,
} as const;

const TIME = {
  conditionTypeId: 2,
  conditionTypeKey: "time",
  displayOrder: 2,
  displayable: true,
} as const;

const ITERATIONS = {
  conditionTypeId: 7,
  conditionTypeKey: "iterations",
  displayOrder: 7,
  displayable: false,
} as const;

const WARM_UP = { stepTypeId: 1, stepTypeKey: "warmup", displayOrder: 1 } as const;

const INTERVAL = { stepTypeId: 3, stepTypeKey: "interval", displayOrder: 3 } as const;

const REST = { stepTypeId: 5, stepTypeKey: "rest", displayOrder: 5 } as const;

const REPEAT = { stepTypeId: 6, stepTypeKey: "repeat", displayOrder: 6 } as const;

interface GarminExecutableStep {
  readonly type: "ExecutableStepDTO";
  readonly stepOrder: number;
  readonly childStepId: number | null;
  readonly stepType: typeof WARM_UP | typeof INTERVAL | typeof REST;
  readonly description: string | null;
  readonly endCondition: typeof LAP_BUTTON | typeof TIME;
  readonly endConditionValue: number | null;
  readonly targetType: typeof NO_TARGET;
  readonly category: string | null;
  readonly exerciseName: string | null;
  readonly weightValue: number | null;
  readonly weightUnit: typeof KILOGRAM | null;
}

interface GarminRepeatGroup {
  readonly type: "RepeatGroupDTO";
  readonly stepOrder: number;
  readonly childStepId: number;
  readonly stepType: typeof REPEAT;
  readonly numberOfIterations: number;
  readonly smartRepeat: false;
  readonly skipLastRestStep: true;
  readonly endCondition: typeof ITERATIONS;
  readonly endConditionValue: number;
  readonly workoutSteps: ReadonlyArray<GarminExecutableStep>;
}

export type GarminWorkoutStep = GarminExecutableStep | GarminRepeatGroup;

export interface GarminStrengthWorkout {
  readonly workoutName: string;
  readonly description: string | null;
  readonly sportType: typeof STRENGTH_TRAINING;
  readonly workoutSegments: ReadonlyArray<{
    readonly segmentOrder: number;
    readonly sportType: typeof STRENGTH_TRAINING;
    readonly workoutSteps: ReadonlyArray<GarminWorkoutStep>;
  }>;
}

interface MappedExercise extends CompiledWatchExercise {
  readonly garminCategory: string;
  readonly garminExerciseName: string;
}

interface SetsOnWatch {
  readonly exercise: MappedExercise;
  readonly stepType: typeof WARM_UP | typeof INTERVAL;
  readonly sets: number;
  readonly restSeconds: number | null;
}

const isMapped = (exercise: CompiledWatchExercise): exercise is MappedExercise =>
  exercise.garminCategory !== null && exercise.garminExerciseName !== null;

const refusedWorkout = (reason: string) =>
  Result.fail(new WorkoutSyncValidationError({ operation: "compileWorkout", reason }));

const loadOnWatch = ({ loadKg }: CompiledWatchExercise) =>
  loadKg !== null && loadKg > 0 ? loadKg : null;

const describeSet = ({ exercise, stepType }: SetsOnWatch): string => {
  if (stepType === WARM_UP) {
    return "Rozgrzewka";
  }

  const { repsMin, repsMax } = exercise;
  const loadKg = loadOnWatch(exercise);

  return [
    `${repsMin === repsMax ? repsMin : `${repsMin}–${repsMax}`} powt.`,
    ...(loadKg === null ? [] : [`${String(loadKg).replace(".", ",")} kg`]),
  ].join(" · ");
};

const setStep = (
  block: SetsOnWatch,
  stepOrder: number,
  childStepId: number | null,
): GarminExecutableStep => {
  const loadKg = block.stepType === WARM_UP ? null : loadOnWatch(block.exercise);

  return {
    type: "ExecutableStepDTO",
    stepOrder,
    childStepId,
    stepType: block.stepType,
    description: describeSet(block),
    endCondition: LAP_BUTTON,
    endConditionValue: null,
    targetType: NO_TARGET,
    category: block.exercise.garminCategory,
    exerciseName: block.exercise.garminExerciseName,
    weightValue: loadKg,
    weightUnit: loadKg === null ? null : KILOGRAM,
  };
};

const restStep = (
  restSeconds: number | null,
  stepOrder: number,
  childStepId: number,
): GarminExecutableStep => ({
  type: "ExecutableStepDTO",
  stepOrder,
  childStepId,
  stepType: REST,
  description: null,
  endCondition: restSeconds === null ? LAP_BUTTON : TIME,
  endConditionValue: restSeconds,
  targetType: NO_TARGET,
  category: null,
  exerciseName: null,
  weightValue: null,
  weightUnit: null,
});

const repeatGroup = (
  block: SetsOnWatch,
  stepOrder: number,
  childStepId: number,
): GarminRepeatGroup => ({
  type: "RepeatGroupDTO",
  stepOrder,
  childStepId,
  stepType: REPEAT,
  numberOfIterations: block.sets,
  smartRepeat: false,
  skipLastRestStep: true,
  endCondition: ITERATIONS,
  endConditionValue: block.sets,
  workoutSteps: [
    setStep(block, stepOrder + 1, childStepId),
    restStep(block.restSeconds, stepOrder + 2, childStepId),
  ],
});

const setsOnWatch = (exercise: MappedExercise): ReadonlyArray<SetsOnWatch> =>
  [
    { exercise, stepType: WARM_UP, sets: exercise.warmUpSets, restSeconds: null },
    {
      exercise,
      stepType: INTERVAL,
      sets: exercise.workingSets,
      restSeconds: exercise.restSeconds,
    },
  ].filter(({ sets }) => sets > 0);

const stepsOf = (blocks: ReadonlyArray<SetsOnWatch>): ReadonlyArray<GarminWorkoutStep> => {
  const steps: Array<GarminWorkoutStep> = [];
  let stepOrder = 1;
  let childStepId = 1;

  for (const block of blocks) {
    if (block.sets === 1) {
      steps.push(setStep(block, stepOrder, null));
      stepOrder += 1;
      continue;
    }

    const group = repeatGroup(block, stepOrder, childStepId);

    steps.push(group);
    stepOrder += 1 + group.workoutSteps.length;
    childStepId += 1;
  }

  return steps;
};

export const compileGarminStrengthWorkout = (
  workout: CompiledWatchWorkout,
): Result.Result<GarminStrengthWorkout, WorkoutSyncValidationError> => {
  const unmapped = workout.exercises.filter((exercise) => !isMapped(exercise));

  if (unmapped.length > 0) {
    return refusedWorkout(unmappedExercisesRefusal(unmapped.map(({ name }) => name)));
  }

  const stepCount = estimateGarminStepCount(
    workout.exercises.map(({ warmUpSets, workingSets }) => ({
      warmUpSets,
      targetSets: workingSets,
    })),
  );

  if (stepCount > MAX_WATCH_STEPS) {
    return refusedWorkout(
      `The workout takes ${stepCount} steps and the watch holds at most ${MAX_WATCH_STEPS}`,
    );
  }

  return Result.succeed({
    workoutName: workout.title,
    description: workout.note,
    sportType: STRENGTH_TRAINING,
    workoutSegments: [
      {
        segmentOrder: 1,
        sportType: STRENGTH_TRAINING,
        workoutSteps: stepsOf(workout.exercises.filter(isMapped).flatMap(setsOnWatch)),
      },
    ],
  });
};

const NullableFinite = Schema.optional(Schema.NullOr(Schema.Finite));

const NullableString = Schema.optional(Schema.NullOr(Schema.String));

const GarminExerciseCandidate = Schema.Struct({
  category: NullableString,
  name: NullableString,
  probability: NullableFinite,
});

type GarminExerciseCandidate = typeof GarminExerciseCandidate.Type;

const GarminExerciseSet = Schema.Struct({
  setType: NullableString,
  repetitionCount: NullableFinite,
  weight: NullableFinite,
  wktStepIndex: NullableFinite,
  exercises: Schema.optional(Schema.NullOr(Schema.Array(GarminExerciseCandidate))),
});

export const GarminExerciseSetsPayload = Schema.Struct({
  exerciseSets: Schema.optional(Schema.NullOr(Schema.Array(GarminExerciseSet))),
});

type GarminExerciseSetsPayload = typeof GarminExerciseSetsPayload.Type;

export const GarminActivityDetailPayload = Schema.Struct({
  metadataDTO: Schema.optional(
    Schema.NullOr(Schema.Struct({ associatedWorkoutId: NullableFinite })),
  ),
  summaryDTO: Schema.optional(Schema.NullOr(Schema.Struct({ directWorkoutRpe: NullableFinite }))),
});

type GarminActivityDetailPayload = typeof GarminActivityDetailPayload.Type;

const presentText = (value: string | null | undefined) =>
  value === undefined || value === null || value.trim().length === 0 ? null : value;

const isRecognized = ({ category, probability }: GarminExerciseCandidate) =>
  presentText(category) !== null && category !== UNKNOWN_EXERCISE && (probability ?? 0) > 0;

const likeliest = (
  candidates: ReadonlyArray<GarminExerciseCandidate>,
): GarminExerciseCandidate | null =>
  candidates.reduce<GarminExerciseCandidate | null>(
    (best, candidate) =>
      best === null || (candidate.probability ?? 0) > (best.probability ?? 0) ? candidate : best,
    null,
  );

const loadFromGrams = (grams: number | null | undefined) =>
  grams !== undefined && grams !== null && grams > 0
    ? Math.round((grams / GRAMS_PER_KILOGRAM) * 100) / 100
    : null;

export const parseGarminExerciseSets = ({
  exerciseSets,
}: GarminExerciseSetsPayload): ReadonlyArray<WatchStrengthSet> =>
  (exerciseSets ?? [])
    .filter(({ setType }) => setType === "ACTIVE")
    .map(({ exercises, repetitionCount, weight, wktStepIndex }) => {
      const candidates = exercises ?? [];
      const exercise = likeliest(candidates.filter(isRecognized)) ?? likeliest(candidates);

      return {
        garminCategory: presentText(exercise?.category),
        garminExerciseName: presentText(exercise?.name),
        reps: repetitionCount ?? null,
        loadKg: loadFromGrams(weight),
        wktStepIndex: wktStepIndex ?? null,
      };
    });

export const parseGarminActivityDetail = ({
  metadataDTO,
  summaryDTO,
}: GarminActivityDetailPayload): Omit<WatchStrengthActivityData, "sets"> => {
  const associatedWorkoutId = metadataDTO?.associatedWorkoutId ?? null;
  const rpe = summaryDTO?.directWorkoutRpe ?? null;

  return {
    externalWorkoutId:
      associatedWorkoutId === null ? null : ExternalWorkoutId.make(String(associatedWorkoutId)),
    perceivedExertion:
      rpe === null || rpe <= 0
        ? null
        : Math.max(1, Math.min(MAX_PERCEIVED_EXERTION, Math.round(rpe / RPE_POINTS_PER_EXERTION))),
  };
};
