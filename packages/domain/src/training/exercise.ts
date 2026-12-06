import { Schema } from "effect";

export const EXERCISE_NAME_MAX_LENGTH = 100;

export const ExerciseId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ExerciseId"));

export type ExerciseId = typeof ExerciseId.Type;

export const ExerciseName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(EXERCISE_NAME_MAX_LENGTH),
).pipe(Schema.brand("ExerciseName"));

export type ExerciseName = typeof ExerciseName.Type;

export const MUSCLE_GROUPS = [
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "core",
  "quadriceps",
  "hamstrings",
  "glutes",
  "calves",
] as const;

export const MuscleGroup = Schema.Literals(MUSCLE_GROUPS);

export type MuscleGroup = typeof MuscleGroup.Type;

export const Equipment = Schema.Literals([
  "barbell",
  "dumbbell",
  "machine",
  "cable",
  "bodyweight",
  "kettlebell",
  "other",
]);

export type Equipment = typeof Equipment.Type;

export class Exercise extends Schema.Class<Exercise, { readonly brand: unique symbol }>("Exercise")(
  {
    id: ExerciseId,
    name: ExerciseName,
    primaryMuscleGroup: MuscleGroup,
    secondaryMuscleGroups: Schema.Array(MuscleGroup),
    equipment: Schema.NullOr(Equipment),
    builtIn: Schema.Boolean,
  },
) {}

const hasDistinctMuscleGroups = (exercise: {
  readonly primaryMuscleGroup: MuscleGroup;
  readonly secondaryMuscleGroups?: ReadonlyArray<MuscleGroup> | undefined;
}) => {
  const secondary = exercise.secondaryMuscleGroups ?? [];

  return (
    !secondary.includes(exercise.primaryMuscleGroup) && new Set(secondary).size === secondary.length
  );
};

export const NewExercise = Schema.Struct({
  name: ExerciseName,
  primaryMuscleGroup: MuscleGroup,
  secondaryMuscleGroups: Schema.optional(Schema.Array(MuscleGroup)),
  equipment: Schema.optional(Equipment),
}).check(
  Schema.makeFilter(hasDistinctMuscleGroups, {
    expected: "secondary Muscle Groups that are distinct and do not repeat the primary one",
  }),
);

export type NewExercise = typeof NewExercise.Type;
