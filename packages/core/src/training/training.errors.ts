import type {
  WorkoutSyncAuthError,
  WorkoutSyncUnavailableError,
  WorkoutSyncValidationError,
} from "@body-os/domain/training/training.errors";
import { Schema } from "effect";

export class TrainingStorageError extends Schema.TaggedError<
  TrainingStorageError,
  { readonly brand: unique symbol }
>()("TrainingStorageError", { operation: Schema.String, cause: Schema.Defect() }) {}

export type WorkoutSyncError =
  | WorkoutSyncUnavailableError
  | WorkoutSyncAuthError
  | WorkoutSyncValidationError;
