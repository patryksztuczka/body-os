import type { TrainingClientError, WorkoutSyncError } from "@body-os/client-runtime/training";
import type {
  ExerciseAlreadyMappedError,
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  ExerciseWatchAliasNotFoundError,
  GarminExerciseTakenError,
  PlannedWorkoutNotFoundError,
  StrengthSessionNotFoundError,
  TemplateNotFoundError,
  WorkoutDraftNotFoundError,
} from "@body-os/domain/training/training.errors";
import { Cause, Match, Option } from "effect";

import { m } from "../../../paraglide/messages.js";

export type TrainingFailure =
  | TrainingClientError
  | WorkoutSyncError
  | ExerciseAlreadyMappedError
  | ExerciseNameTakenError
  | ExerciseNotFoundError
  | ExerciseWatchAliasNotFoundError
  | GarminExerciseTakenError
  | PlannedWorkoutNotFoundError
  | StrengthSessionNotFoundError
  | TemplateNotFoundError
  | WorkoutDraftNotFoundError;

const reasons: Record<TrainingFailure["_tag"], () => string> = {
  TrainingUnavailableError: m.training_failure_unavailable,
  UnauthorizedError: m.auth_session_expired,
  ExerciseAlreadyMappedError: m.training_failure_already_mapped,
  ExerciseNameTakenError: m.training_failure_name_taken,
  ExerciseNotFoundError: m.training_failure_exercise_not_found,
  ExerciseWatchAliasNotFoundError: m.training_failure_alias_not_found,
  GarminExerciseTakenError: m.training_failure_garmin_taken,
  PlannedWorkoutNotFoundError: m.training_failure_planned_not_found,
  StrengthSessionNotFoundError: m.training_failure_session_not_found,
  TemplateNotFoundError: m.training_failure_template_not_found,
  WorkoutDraftNotFoundError: m.training_failure_draft_not_found,
  WorkoutSyncAuthError: m.training_failure_sync_auth,
  WorkoutSyncUnavailableError: m.training_failure_sync_unavailable,
  WorkoutSyncValidationError: m.training_failure_sync_refused,
};

export const reasonOf = ({ _tag }: TrainingFailure): string => reasons[_tag]();

export const failureReason = (cause: Cause.Cause<TrainingFailure>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: m.training_failure_unexpected,
    onSome: reasonOf,
  });

const isKnownTag = (text: string): text is TrainingFailure["_tag"] => Object.hasOwn(reasons, text);

export const isRejection = (lastError: string): boolean =>
  isKnownTag(lastError) && lastError !== "UnauthorizedError";

export const uploadFailureReason = (lastError: string): string =>
  isKnownTag(lastError) ? reasons[lastError]() : m.training_failure_unavailable();

export const watchRefusalReason = (syncError: string): string =>
  Match.value(syncError).pipe(
    Match.when(
      (text) => text.startsWith("Not linked to a Garmin exercise"),
      m.training_refusal_not_linked,
    ),
    Match.when((text) => text.includes("the watch holds at most"), m.training_refusal_too_long),
    Match.when(
      (text) => text.includes("no longer exists in Garmin Connect"),
      m.training_refusal_deleted,
    ),
    Match.orElse(() => m.training_refusal_other()),
  );
