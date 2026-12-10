import { Schema } from "effect";

import { ExerciseId, GarminCategory, GarminExerciseName } from "./exercise.ts";

export const ExerciseWatchAliasId = Schema.String.check(Schema.isUUID()).pipe(
  Schema.brand("ExerciseWatchAliasId"),
);

export type ExerciseWatchAliasId = typeof ExerciseWatchAliasId.Type;

export const NewExerciseWatchAlias = Schema.Struct({
  garminCategory: GarminCategory,
  garminExerciseName: Schema.NullOr(GarminExerciseName),
  exerciseId: ExerciseId,
});

export type NewExerciseWatchAlias = typeof NewExerciseWatchAlias.Type;

export class ExerciseWatchAlias extends Schema.Class<
  ExerciseWatchAlias,
  { readonly brand: unique symbol }
>("ExerciseWatchAlias")({
  id: ExerciseWatchAliasId,
  ...NewExerciseWatchAlias.fields,
  createdAt: Schema.DateTimeUtcFromString,
}) {}
