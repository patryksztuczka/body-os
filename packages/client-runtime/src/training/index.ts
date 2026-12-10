export { TrainingClient, TrainingHttpClientLayer } from "./training-client.ts";

export type {
  ExerciseFavouriteChange,
  ExerciseMappingChange,
  PlannedWorkoutChange,
  PlannedWorkoutMove,
  PlannedWorkoutRemoval,
  StrengthSessionChange,
  TemplateUpdate,
  TrainingClientApi,
  TrainingClientError,
  WatchPull,
  WatchPush,
  WorkoutDraftConfirmation,
  WorkoutSyncError,
} from "./training-client.ts";

export { TrainingProtocolError, TrainingUnavailableError } from "./training-client.errors.ts";

export {
  applyRecoveryAdjustment,
  confirmWorkoutDraft,
  createExercise,
  createPlannedWorkout,
  createTemplate,
  exercises,
  logStrengthSession,
  plannedWorkouts,
  previousPerformance,
  pushWorkoutsToWatch,
  removePlannedWorkout,
  removeStrengthSession,
  removeTemplate,
  removeWatchAlias,
  reschedulePlannedWorkout,
  savedPlanReactivity,
  setExerciseFavourite,
  setWatchAlias,
  strengthSession,
  strengthSessionReactivity,
  syncSettings,
  syncTrainingFromWatch,
  templatePreviousPerformance,
  templates,
  trainingDraftReactivity,
  trainingReactivity,
  updateExerciseMapping,
  updatePlannedWorkout,
  updateStrengthSession,
  updateSyncSettings,
  updateTemplate,
  watchAliases,
  weekTrainingLoad,
  workoutDrafts,
} from "./training.atoms.ts";

export type { PlannedWorkoutRangeKey } from "./training.atoms.ts";
