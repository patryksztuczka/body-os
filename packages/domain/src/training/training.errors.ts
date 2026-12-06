import { Schema } from "effect";

import { ExerciseId, ExerciseName } from "./exercise.ts";
import { TemplateId } from "./template.ts";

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
