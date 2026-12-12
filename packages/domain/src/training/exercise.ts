import { Schema } from "effect";

export const EXERCISE_NAME_MAX_LENGTH = 160;

export const GARMIN_CATEGORY_MAX_LENGTH = 80;

export const GARMIN_EXERCISE_NAME_MAX_LENGTH = 120;

export const UNKNOWN_GARMIN_CATEGORY = "UNKNOWN";

export const EXERCISE_QUERY_MAX_LENGTH = 100;

export const MAX_LISTED_EXERCISES = 2000;

export const ExerciseId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("ExerciseId"));

export type ExerciseId = typeof ExerciseId.Type;

export const ExerciseName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(EXERCISE_NAME_MAX_LENGTH),
).pipe(Schema.brand("ExerciseName"));

export type ExerciseName = typeof ExerciseName.Type;

export const EnglishExerciseName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(EXERCISE_NAME_MAX_LENGTH),
);

export const GarminCategory = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(GARMIN_CATEGORY_MAX_LENGTH),
);

export const GarminExerciseName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(GARMIN_EXERCISE_NAME_MAX_LENGTH),
);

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
    englishName: Schema.NullOr(EnglishExerciseName),
    garminCategory: Schema.NullOr(GarminCategory),
    garminExerciseName: Schema.NullOr(GarminExerciseName),
    popular: Schema.Boolean,
    favourite: Schema.Boolean,
    lastUsedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
  },
) {}

export const ExerciseFilter = Schema.Struct({
  query: Schema.optional(
    Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(EXERCISE_QUERY_MAX_LENGTH)),
  ),
  muscleGroup: Schema.optional(MuscleGroup),
  equipment: Schema.optional(Equipment),
  popularOnly: Schema.optional(Schema.Boolean),
  favouritesOnly: Schema.optional(Schema.Boolean),
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_LISTED_EXERCISES })),
  ),
});

export type ExerciseFilter = typeof ExerciseFilter.Type;

const hasDistinctMuscleGroups = (exercise: {
  readonly primaryMuscleGroup: MuscleGroup;
  readonly secondaryMuscleGroups?: ReadonlyArray<MuscleGroup> | undefined;
}) => {
  const secondary = exercise.secondaryMuscleGroups ?? [];

  return (
    !secondary.includes(exercise.primaryMuscleGroup) && new Set(secondary).size === secondary.length
  );
};

const namesItsGarminCategory = (exercise: {
  readonly garminCategory?: string | null | undefined;
  readonly garminExerciseName?: string | null | undefined;
}) => (exercise.garminExerciseName ?? null) === null || (exercise.garminCategory ?? null) !== null;

const garminCategoryIsNamed = Schema.makeFilter(namesItsGarminCategory, {
  expected: "a garminCategory whenever garminExerciseName is given",
});

export const NewExercise = Schema.Struct({
  name: ExerciseName,
  primaryMuscleGroup: MuscleGroup,
  secondaryMuscleGroups: Schema.optional(Schema.Array(MuscleGroup)),
  equipment: Schema.optional(Equipment),
  englishName: Schema.optional(EnglishExerciseName),
  garminCategory: Schema.optional(GarminCategory),
  garminExerciseName: Schema.optional(GarminExerciseName),
}).check(
  Schema.makeFilter(hasDistinctMuscleGroups, {
    expected: "secondary Muscle Groups that are distinct and do not repeat the primary one",
  }),
  garminCategoryIsNamed,
);

export type NewExercise = typeof NewExercise.Type;

export const GarminMapping = Schema.Struct({
  garminCategory: Schema.NullOr(GarminCategory),
  garminExerciseName: Schema.NullOr(GarminExerciseName),
});

export type GarminMapping = typeof GarminMapping.Type;

export const ExerciseMappingUpdate = Schema.Struct({
  id: ExerciseId,
  ...GarminMapping.fields,
}).check(garminCategoryIsNamed);
