import { Day } from "@body-os/domain/telemetry/day";
import type { ExerciseId, NewExercise } from "@body-os/domain/training/exercise";
import type { NewPlannedWorkout, PlannedWorkoutId } from "@body-os/domain/training/planned-workout";
import type {
  NewStrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import type { TrainingSyncPreferences } from "@body-os/domain/training/sync-settings";
import type { NewTemplate, TemplateId } from "@body-os/domain/training/template";
import type {
  ExerciseWatchAliasId,
  NewExerciseWatchAlias,
} from "@body-os/domain/training/watch-alias";
import { Option } from "effect";
import { Atom } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { TrainingClient } from "./training-client.ts";
import type {
  ExerciseMappingChange,
  PlannedWorkoutChange,
  PlannedWorkoutMove,
  PlannedWorkoutRemoval,
  StrengthSessionChange,
  TemplateUpdate,
  WatchPull,
  WatchPush,
  WorkoutDraftChange,
  WorkoutDraftConfirmation,
} from "./training-client.ts";

export const trainingReactivity = ["training-load"] as const;

export const trainingDraftReactivity = ["training-drafts"] as const;

const trainingExerciseKeys = ["training-exercises"] as const;

const trainingAliasKeys = ["training-watch-aliases"] as const;

const trainingTemplateKeys = ["training-templates"] as const;

const trainingPlannedKeys = ["training-planned-workouts"] as const;

const trainingSyncSettingsKeys = ["training-sync-settings"] as const;

const previousPerformanceKeys = ["training-previous-performance"] as const;

export const savedPlanReactivity = [
  ...trainingExerciseKeys,
  ...trainingTemplateKeys,
  ...trainingPlannedKeys,
] as const;

export const strengthSessionReactivity = [
  ...trainingReactivity,
  ...previousPerformanceKeys,
  ...trainingPlannedKeys,
] as const;

const sessionOrDraftKeys = [...strengthSessionReactivity, ...trainingDraftReactivity];

export const exercises = clientRuntime
  .atom(TrainingClient.use((client) => client.listExercises()))
  .pipe(Atom.withReactivity(trainingExerciseKeys), Atom.keepAlive);

export const templates = clientRuntime
  .atom(TrainingClient.use((client) => client.listTemplates))
  .pipe(Atom.withReactivity(trainingTemplateKeys), Atom.keepAlive);

export const watchAliases = clientRuntime
  .atom(TrainingClient.use((client) => client.listWatchAliases))
  .pipe(Atom.withReactivity(trainingAliasKeys), Atom.keepAlive);

export const workoutDrafts = clientRuntime
  .atom(TrainingClient.use((client) => client.listWorkoutDrafts))
  .pipe(Atom.withReactivity(trainingDraftReactivity), Atom.keepAlive);

export const syncSettings = clientRuntime
  .atom(TrainingClient.use((client) => client.getSyncSettings))
  .pipe(Atom.withReactivity(trainingSyncSettingsKeys), Atom.keepAlive);

export type PlannedWorkoutRangeKey = `${Day}:${Day}`;

export const plannedWorkouts = Atom.family((range: PlannedWorkoutRangeKey) => {
  const [from = "", to = ""] = range.split(":");

  return clientRuntime
    .atom(TrainingClient.use((client) => client.listPlannedWorkouts(Day.make(from), Day.make(to))))
    .pipe(Atom.withReactivity(trainingPlannedKeys));
});

export const strengthSession = Atom.family((id: StrengthSessionId) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getStrengthSession(id)))
    .pipe(Atom.withReactivity([...trainingReactivity, ...trainingDraftReactivity])),
);

export const weekTrainingLoad = Atom.family((day: Day) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getTrainingLoad(Option.some(day))))
    .pipe(Atom.withReactivity(trainingReactivity)),
);

export const previousPerformance = Atom.family((exerciseId: ExerciseId) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getPreviousPerformance(exerciseId)))
    .pipe(Atom.withReactivity(previousPerformanceKeys)),
);

export const templatePreviousPerformance = Atom.family((id: TemplateId) =>
  clientRuntime
    .atom(TrainingClient.use((client) => client.getTemplatePreviousPerformance(id)))
    .pipe(Atom.withReactivity(previousPerformanceKeys)),
);

export const createExercise = clientRuntime.fn(
  (exercise: NewExercise) => TrainingClient.use((client) => client.createExercise(exercise)),
  { reactivityKeys: trainingExerciseKeys },
);

export const updateExerciseMapping = clientRuntime.fn(
  (change: ExerciseMappingChange) =>
    TrainingClient.use((client) => client.updateExerciseMapping(change)),
  { reactivityKeys: [...trainingExerciseKeys, ...trainingPlannedKeys] },
);

export const setExerciseFavourite = Atom.family((id: ExerciseId) =>
  clientRuntime.fn(
    (favourite: boolean) =>
      TrainingClient.use((client) => client.setExerciseFavourite({ id, favourite })),
    { reactivityKeys: trainingExerciseKeys },
  ),
);

export const setWatchAlias = clientRuntime.fn(
  (alias: NewExerciseWatchAlias) => TrainingClient.use((client) => client.setWatchAlias(alias)),
  { reactivityKeys: trainingAliasKeys },
);

export const removeWatchAlias = clientRuntime.fn(
  (id: ExerciseWatchAliasId) => TrainingClient.use((client) => client.removeWatchAlias(id)),
  { reactivityKeys: trainingAliasKeys },
);

const templateChangeKeys = [...trainingTemplateKeys, ...trainingPlannedKeys];

export const createTemplate = clientRuntime.fn(
  (template: NewTemplate) => TrainingClient.use((client) => client.createTemplate(template)),
  { reactivityKeys: templateChangeKeys },
);

export const updateTemplate = clientRuntime.fn(
  (template: TemplateUpdate) => TrainingClient.use((client) => client.updateTemplate(template)),
  { reactivityKeys: [...templateChangeKeys, ...previousPerformanceKeys] },
);

export const removeTemplate = clientRuntime.fn(
  (id: TemplateId) => TrainingClient.use((client) => client.removeTemplate(id)),
  { reactivityKeys: templateChangeKeys },
);

export const createPlannedWorkout = clientRuntime.fn(
  (workout: NewPlannedWorkout) =>
    TrainingClient.use((client) => client.createPlannedWorkout(workout)),
  { reactivityKeys: trainingPlannedKeys },
);

export const updatePlannedWorkout = clientRuntime.fn(
  (change: PlannedWorkoutChange) =>
    TrainingClient.use((client) => client.updatePlannedWorkout(change)),
  { reactivityKeys: trainingPlannedKeys },
);

export const reschedulePlannedWorkout = clientRuntime.fn(
  (move: PlannedWorkoutMove) =>
    TrainingClient.use((client) => client.reschedulePlannedWorkout(move)),
  { reactivityKeys: trainingPlannedKeys },
);

export const removePlannedWorkout = clientRuntime.fn(
  (removal: PlannedWorkoutRemoval) =>
    TrainingClient.use((client) => client.removePlannedWorkout(removal)),
  { reactivityKeys: trainingPlannedKeys },
);

export const applyRecoveryAdjustment = clientRuntime.fn(
  (id: PlannedWorkoutId) => TrainingClient.use((client) => client.applyRecoveryAdjustment(id)),
  { reactivityKeys: trainingPlannedKeys },
);

export const logStrengthSession = clientRuntime.fn(
  (session: NewStrengthSession) =>
    TrainingClient.use((client) => client.logStrengthSession(session)),
  { reactivityKeys: strengthSessionReactivity },
);

export const updateStrengthSession = clientRuntime.fn(
  (change: StrengthSessionChange) =>
    TrainingClient.use((client) => client.updateStrengthSession(change)),
  { reactivityKeys: sessionOrDraftKeys },
);

export const removeStrengthSession = clientRuntime.fn(
  (id: StrengthSessionId) => TrainingClient.use((client) => client.removeStrengthSession(id)),
  { reactivityKeys: sessionOrDraftKeys },
);

export const updateWorkoutDraft = clientRuntime.fn(
  (change: WorkoutDraftChange) => TrainingClient.use((client) => client.updateWorkoutDraft(change)),
  { reactivityKeys: trainingDraftReactivity },
);

export const confirmWorkoutDraft = clientRuntime.fn(
  (confirmation: WorkoutDraftConfirmation) =>
    TrainingClient.use((client) => client.confirmWorkoutDraft(confirmation)),
  { reactivityKeys: [...sessionOrDraftKeys, ...trainingAliasKeys] },
);

export const updateSyncSettings = clientRuntime.fn(
  (preferences: TrainingSyncPreferences) =>
    TrainingClient.use((client) => client.updateSyncSettings(preferences)),
  { reactivityKeys: [...trainingSyncSettingsKeys, ...trainingPlannedKeys] },
);

export const syncTrainingFromWatch = clientRuntime.fn(
  (pull: WatchPull) => TrainingClient.use((client) => client.syncTrainingFromWatch(pull)),
  { reactivityKeys: trainingDraftReactivity },
);

export const pushWorkoutsToWatch = clientRuntime.fn(
  (push: WatchPush) => TrainingClient.use((client) => client.pushWorkoutsToWatch(push)),
  { reactivityKeys: trainingPlannedKeys },
);
