import { Schema } from "effect";

import { ExerciseId, ExerciseName, GarminCategory, GarminExerciseName } from "./exercise.ts";
import { PlannedWorkoutId } from "./planned-workout.ts";
import { StrengthSessionId } from "./strength-session.ts";
import { TemplateId } from "./template.ts";
import { ExerciseWatchAliasId } from "./watch-alias.ts";

export class ExerciseNotFoundError extends Schema.TaggedError<
  ExerciseNotFoundError,
  { readonly brand: unique symbol }
>()("ExerciseNotFoundError", { id: ExerciseId }, { httpApiStatus: 404 }) {}

export class ExerciseNameTakenError extends Schema.TaggedError<
  ExerciseNameTakenError,
  { readonly brand: unique symbol }
>()("ExerciseNameTakenError", { exerciseName: ExerciseName }, { httpApiStatus: 409 }) {}

export class TemplateNotFoundError extends Schema.TaggedError<
  TemplateNotFoundError,
  { readonly brand: unique symbol }
>()("TemplateNotFoundError", { id: TemplateId }, { httpApiStatus: 404 }) {}

export class ExerciseAlreadyMappedError extends Schema.TaggedError<
  ExerciseAlreadyMappedError,
  { readonly brand: unique symbol }
>()("ExerciseAlreadyMappedError", { id: ExerciseId }, { httpApiStatus: 409 }) {}

export class GarminExerciseTakenError extends Schema.TaggedError<
  GarminExerciseTakenError,
  { readonly brand: unique symbol }
>()(
  "GarminExerciseTakenError",
  {
    garminCategory: Schema.NullOr(GarminCategory),
    garminExerciseName: Schema.NullOr(GarminExerciseName),
  },
  { httpApiStatus: 409 },
) {}

export class ExerciseWatchAliasNotFoundError extends Schema.TaggedError<
  ExerciseWatchAliasNotFoundError,
  { readonly brand: unique symbol }
>()("ExerciseWatchAliasNotFoundError", { id: ExerciseWatchAliasId }, { httpApiStatus: 404 }) {}

export class PlannedWorkoutNotFoundError extends Schema.TaggedError<
  PlannedWorkoutNotFoundError,
  { readonly brand: unique symbol }
>()("PlannedWorkoutNotFoundError", { id: PlannedWorkoutId }, { httpApiStatus: 404 }) {}

export class StrengthSessionNotFoundError extends Schema.TaggedError<
  StrengthSessionNotFoundError,
  { readonly brand: unique symbol }
>()("StrengthSessionNotFoundError", { id: StrengthSessionId }, { httpApiStatus: 404 }) {}

export class WorkoutDraftNotFoundError extends Schema.TaggedError<
  WorkoutDraftNotFoundError,
  { readonly brand: unique symbol }
>()("WorkoutDraftNotFoundError", { id: StrengthSessionId }, { httpApiStatus: 404 }) {}

export class WorkoutSyncUnavailableError extends Schema.TaggedError<
  WorkoutSyncUnavailableError,
  { readonly brand: unique symbol }
>()(
  "WorkoutSyncUnavailableError",
  { operation: Schema.String, reason: Schema.String },
  { httpApiStatus: 503 },
) {}

export class WorkoutSyncAuthError extends Schema.TaggedError<
  WorkoutSyncAuthError,
  { readonly brand: unique symbol }
>()("WorkoutSyncAuthError", { reason: Schema.String }, { httpApiStatus: 401 }) {}

export class WorkoutSyncValidationError extends Schema.TaggedError<
  WorkoutSyncValidationError,
  { readonly brand: unique symbol }
>()(
  "WorkoutSyncValidationError",
  { operation: Schema.String, reason: Schema.String },
  { httpApiStatus: 422 },
) {}
