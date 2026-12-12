import { implement } from "@body-os/capability";
import { TrainingService } from "@body-os/core/training";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  ApplyRecoveryAdjustment,
  ConfirmWorkoutDraft,
  CreateExercise,
  CreatePlannedWorkout,
  CreateTemplate,
  GetPreviousPerformance,
  GetStrengthSession,
  GetTemplatePreviousPerformance,
  GetTrainingLoad,
  GetTrainingSyncSettings,
  ListExerciseWatchAliases,
  ListExercises,
  ListPlannedWorkouts,
  ListTemplates,
  ListWorkoutDrafts,
  LogStrengthSession,
  PushWorkoutsToWatch,
  RemoveExerciseWatchAlias,
  RemovePlannedWorkout,
  RemoveStrengthSession,
  RemoveTemplate,
  ReschedulePlannedWorkout,
  SetExerciseFavourite,
  SetExerciseWatchAlias,
  SyncTrainingFromWatch,
  UpdateExerciseMapping,
  UpdatePlannedWorkout,
  UpdateStrengthSession,
  UpdateTemplate,
  UpdateTrainingSyncSettings,
  UpdateWorkoutDraft,
} from "@body-os/domain/training/training.contracts";
import { Effect, Option } from "effect";

import { pullFreshWorkoutDrafts } from "../watch-sync.ts";

export const TrainingCapabilities = [
  implement(ListExercises, (filter) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { exercises: yield* training.listExercises(user.id, filter) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(CreateExercise, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.createExercise(user.id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ListTemplates, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { templates: yield* training.listTemplates(user.id) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(CreateTemplate, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.createTemplate(user.id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdateTemplate, ({ id, ...input }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.updateTemplate(user.id, id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(RemoveTemplate, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.removeTemplate(user.id, id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(GetPreviousPerformance, ({ exerciseId }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;
      const previous = yield* training.previousPerformance(user.id, exerciseId);

      return { previousPerformance: Option.getOrNull(previous) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(GetTemplatePreviousPerformance, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { previousPerformances: yield* training.templatePreviousPerformance(user.id, id) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(LogStrengthSession, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.logStrengthSession(user.id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(GetTrainingLoad, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.trainingLoad(user.id, day);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdateExerciseMapping, ({ id, ...mapping }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.updateExerciseMapping(user.id, id, mapping);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(SetExerciseFavourite, ({ id, favourite }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.setExerciseFavourite(user.id, id, favourite);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ListExerciseWatchAliases, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { aliases: yield* training.listWatchAliases(user.id) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(SetExerciseWatchAlias, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.setWatchAlias(user.id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(RemoveExerciseWatchAlias, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.removeWatchAlias(user.id, id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ListPlannedWorkouts, ({ from, to }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { plannedWorkouts: yield* training.listPlannedWorkouts(user.id, from, to) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(CreatePlannedWorkout, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { plannedWorkouts: yield* training.createPlannedWorkout(user.id, input) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdatePlannedWorkout, ({ id, ...input }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { plannedWorkouts: yield* training.updatePlannedWorkout(user.id, id, input) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ReschedulePlannedWorkout, ({ id, day, scope }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { plannedWorkouts: yield* training.reschedulePlannedWorkout(user.id, id, day, scope) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(RemovePlannedWorkout, ({ id, scope }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.removePlannedWorkout(user.id, id, scope);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ApplyRecoveryAdjustment, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.applyRecoveryAdjustment(user.id, id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(GetStrengthSession, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.getStrengthSession(user.id, id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdateStrengthSession, ({ id, ...details }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.updateStrengthSession(user.id, id, details);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(RemoveStrengthSession, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.removeStrengthSession(user.id, id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ListWorkoutDrafts, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { drafts: yield* training.listWorkoutDrafts(user.id) };
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdateWorkoutDraft, ({ id, ...update }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.updateWorkoutDraft(user.id, id, update);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(ConfirmWorkoutDraft, ({ id, ...confirmation }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.confirmWorkoutDraft(user.id, id, confirmation);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(GetTrainingSyncSettings, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.getSyncSettings(user.id);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(UpdateTrainingSyncSettings, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.updateSyncSettings(user.id, input);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
  implement(SyncTrainingFromWatch, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;

      return yield* pullFreshWorkoutDrafts(user.id, input);
    }).pipe(Effect.catchTag(["TrainingStorageError", "TelemetryStorageError"], Effect.die)),
  ),
  implement(PushWorkoutsToWatch, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return yield* training.pushWorkoutsToWatch(user.id, day);
    }).pipe(Effect.catchTag("TrainingStorageError", Effect.die)),
  ),
] as const;
