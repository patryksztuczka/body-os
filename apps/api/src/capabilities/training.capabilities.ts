import { implement } from "@body-os/capability";
import { TrainingService } from "@body-os/core/training";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  CreateExercise,
  CreateTemplate,
  GetPreviousPerformance,
  GetTemplatePreviousPerformance,
  GetTrainingLoad,
  ListExercises,
  ListTemplates,
  LogStrengthSession,
  RemoveTemplate,
  UpdateTemplate,
} from "@body-os/domain/training/training.contracts";
import { Effect, Option } from "effect";

export const TrainingCapabilities = [
  implement(ListExercises, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const training = yield* TrainingService;

      return { exercises: yield* training.listExercises(user.id) };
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
] as const;
