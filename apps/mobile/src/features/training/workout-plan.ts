import type { Exercise } from "@body-os/domain/training/exercise";
import { estimateGarminStepCount, MAX_WATCH_STEPS } from "@body-os/domain/training/planned-workout";
import { Load, MAX_REPS } from "@body-os/domain/training/set";
import type { TemplateExercise } from "@body-os/domain/training/template";
import { Option, Schema } from "effect";

import { decimalText, parseDecimal } from "../../shared/decimal.ts";

export type ExercisePlan = {
  readonly key: number;
  readonly exercise: Option.Option<Exercise>;
  readonly target: TemplateExercise;
  readonly load: string;
};

export type TargetChange = Partial<
  Pick<
    TemplateExercise,
    "targetSets" | "targetRepsMin" | "targetRepsMax" | "warmUpSets" | "restSeconds" | "loadMode"
  >
>;

const DEFAULT_TARGET = {
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 12,
  targetRir: 2,
  restSeconds: null,
  warmUpSets: 0,
  targetLoadKg: null,
  loadMode: "progression",
} as const;

const isLoad = Schema.is(Load);

export const isOnWatch = ({
  garminCategory,
  garminExerciseName,
}: Pick<Exercise, "garminCategory" | "garminExerciseName">): boolean =>
  garminCategory !== null && garminExerciseName !== null;

export const plansOf = (
  targets: ReadonlyArray<TemplateExercise>,
  catalog: ReadonlyArray<Exercise>,
): ReadonlyArray<ExercisePlan> => {
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));

  return targets.map((target, key) => ({
    key,
    exercise: Option.fromUndefinedOr(byId.get(target.exerciseId)),
    target,
    load: target.targetLoadKg === null ? "" : decimalText(target.targetLoadKg),
  }));
};

export const addExercises = (
  plans: ReadonlyArray<ExercisePlan>,
  added: ReadonlyArray<Exercise>,
): ReadonlyArray<ExercisePlan> => {
  const firstKey = Math.max(-1, ...plans.map(({ key }) => key)) + 1;

  return [
    ...plans,
    ...added.map((exercise, index) => ({
      key: firstKey + index,
      exercise: Option.some(exercise),
      target: { exerciseId: exercise.id, ...DEFAULT_TARGET },
      load: "",
    })),
  ];
};

const updatePlan = (
  plans: ReadonlyArray<ExercisePlan>,
  key: number,
  update: (plan: ExercisePlan) => ExercisePlan,
) => plans.map((plan) => (plan.key === key ? update(plan) : plan));

const withOrderedReps = (target: TemplateExercise, change: TargetChange): TemplateExercise => {
  const changed = { ...target, ...change };

  if (changed.targetRepsMin <= changed.targetRepsMax) return changed;

  return change.targetRepsMin === undefined
    ? { ...changed, targetRepsMin: changed.targetRepsMax }
    : { ...changed, targetRepsMax: Math.min(MAX_REPS, changed.targetRepsMin) };
};

export const changeTarget = (
  plans: ReadonlyArray<ExercisePlan>,
  key: number,
  change: TargetChange,
): ReadonlyArray<ExercisePlan> =>
  updatePlan(plans, key, (plan) => ({ ...plan, target: withOrderedReps(plan.target, change) }));

export const changeLoad = (
  plans: ReadonlyArray<ExercisePlan>,
  key: number,
  load: string,
): ReadonlyArray<ExercisePlan> => updatePlan(plans, key, (plan) => ({ ...plan, load }));

export const removePlan = (
  plans: ReadonlyArray<ExercisePlan>,
  key: number,
): ReadonlyArray<ExercisePlan> => plans.filter((plan) => plan.key !== key);

export const movePlan = (
  plans: ReadonlyArray<ExercisePlan>,
  key: number,
  offset: -1 | 1,
): ReadonlyArray<ExercisePlan> => {
  const from = plans.findIndex((plan) => plan.key === key);
  const moved = plans[from];
  const to = from + offset;

  if (moved === undefined || plans[to] === undefined) return plans;

  const others = removePlan(plans, key);

  return [...others.slice(0, to), moved, ...others.slice(to)];
};

const loadOf = (text: string): Option.Option<number | null> =>
  text.trim() === "" ? Option.some(null) : Option.filter(parseDecimal(text), isLoad);

export const hasValidLoad = ({ load }: ExercisePlan): boolean => Option.isSome(loadOf(load));

export const targetsOf = (
  plans: ReadonlyArray<ExercisePlan>,
): Option.Option<ReadonlyArray<TemplateExercise>> =>
  Option.filter(
    Option.all(
      plans.map(({ target, load }) =>
        Option.map(loadOf(load), (targetLoadKg) => ({ ...target, targetLoadKg })),
      ),
    ),
    (targets) => targets.length > 0,
  );

export type WatchPreview = {
  readonly steps: number;
  readonly tooLong: boolean;
  readonly notOnWatch: ReadonlyArray<ExercisePlan>;
};

export const watchPreviewOf = (plans: ReadonlyArray<ExercisePlan>): WatchPreview => {
  const steps = estimateGarminStepCount(plans.map(({ target }) => target));

  return {
    steps,
    tooLong: steps > MAX_WATCH_STEPS,
    notOnWatch: plans.filter(({ exercise }) => !Option.exists(exercise, isOnWatch)),
  };
};

export const workingSetsIn = (targets: ReadonlyArray<TemplateExercise>): number =>
  targets.reduce((sum, { targetSets }) => sum + targetSets, 0);
