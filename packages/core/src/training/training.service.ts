import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise, ExerciseId, NewExercise } from "@body-os/domain/training/exercise";
import type {
  NewStrengthSession,
  StrengthSession,
} from "@body-os/domain/training/strength-session";
import type { NewTemplate, Template, TemplateId } from "@body-os/domain/training/template";
import { PreviousPerformance, TrainingLoad } from "@body-os/domain/training/training-load";
import {
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  TemplateNotFoundError,
} from "@body-os/domain/training/training.errors";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { e1rmProgression, topE1rm } from "./e1rm.ts";
import type { TrainingStorageError } from "./training.errors.ts";
import { TrainingStore } from "./training.store.ts";
import type { LatestSets } from "./training.store.ts";
import { dayOf, weekOf, weeksEndingWith } from "./week.ts";
import { weeklyVolume } from "./weekly-volume.ts";

export const PROGRESSION_WEEKS = 12;

export const RECENT_SESSIONS = 10;

export interface TrainingServiceApi {
  readonly listExercises: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingStorageError>;
  readonly createExercise: (
    userId: UserId,
    input: NewExercise,
  ) => Effect.Effect<Exercise, ExerciseNameTakenError | TrainingStorageError>;
  readonly listTemplates: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Template>, TrainingStorageError>;
  readonly createTemplate: (
    userId: UserId,
    input: NewTemplate,
  ) => Effect.Effect<Template, ExerciseNotFoundError | TrainingStorageError>;
  readonly updateTemplate: (
    userId: UserId,
    id: TemplateId,
    input: NewTemplate,
  ) => Effect.Effect<
    Template,
    TemplateNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly removeTemplate: (
    userId: UserId,
    id: TemplateId,
  ) => Effect.Effect<void, TemplateNotFoundError | TrainingStorageError>;
  readonly previousPerformance: (
    userId: UserId,
    exerciseId: ExerciseId,
  ) => Effect.Effect<
    Option.Option<PreviousPerformance>,
    ExerciseNotFoundError | TrainingStorageError
  >;
  readonly templatePreviousPerformance: (
    userId: UserId,
    id: TemplateId,
  ) => Effect.Effect<
    ReadonlyArray<PreviousPerformance>,
    TemplateNotFoundError | TrainingStorageError
  >;
  readonly logStrengthSession: (
    userId: UserId,
    input: NewStrengthSession,
  ) => Effect.Effect<
    StrengthSession,
    ExerciseNotFoundError | TemplateNotFoundError | TrainingStorageError
  >;
  readonly listStrengthSessions: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<StrengthSession>, TrainingStorageError>;
  readonly trainingLoad: (
    userId: UserId,
    day: Day | undefined,
  ) => Effect.Effect<TrainingLoad, TrainingStorageError>;
}

const toPreviousPerformance = (latest: LatestSets) =>
  new PreviousPerformance({ ...latest, topE1rm: topE1rm(latest.sets) });

const latestFirst = (left: StrengthSession, right: StrengthSession) =>
  left.day === right.day
    ? DateTime.toEpochMillis(right.loggedAt) - DateTime.toEpochMillis(left.loggedAt)
    : right.day.localeCompare(left.day);

export class TrainingService extends Context.Service<TrainingService, TrainingServiceApi>()(
  "body-os/core/training/TrainingService",
  {
    make: Effect.gen(function* () {
      const store = yield* TrainingStore;

      const catalogOf = (userId: UserId) =>
        store
          .listExercises(userId)
          .pipe(
            Effect.map(
              (exercises) => new Map(exercises.map((exercise) => [exercise.id, exercise])),
            ),
          );

      const requireExercises = Effect.fn("TrainingService.requireExercises")(function* (
        userId: UserId,
        exerciseIds: ReadonlyArray<ExerciseId>,
      ) {
        const catalog = yield* catalogOf(userId);
        const missing = exerciseIds.find((id) => !catalog.has(id));

        if (missing !== undefined) {
          return yield* new ExerciseNotFoundError({ id: missing });
        }
      });

      const listExercises = Effect.fn("TrainingService.listExercises")(function* (userId: UserId) {
        return yield* store.listExercises(userId);
      });

      const createExercise = Effect.fn("TrainingService.createExercise")(function* (
        userId: UserId,
        input: NewExercise,
      ) {
        const created = yield* store.insertExercise({
          userId,
          name: input.name,
          primaryMuscleGroup: input.primaryMuscleGroup,
          secondaryMuscleGroups: input.secondaryMuscleGroups ?? [],
          equipment: input.equipment ?? null,
        });

        if (Option.isNone(created)) {
          return yield* new ExerciseNameTakenError({ exerciseName: input.name });
        }

        return created.value;
      });

      const listTemplates = Effect.fn("TrainingService.listTemplates")(function* (userId: UserId) {
        return yield* store.listTemplates(userId);
      });

      const createTemplate = Effect.fn("TrainingService.createTemplate")(function* (
        userId: UserId,
        input: NewTemplate,
      ) {
        yield* requireExercises(
          userId,
          input.exercises.map((exercise) => exercise.exerciseId),
        );

        return yield* store.insertTemplate({
          userId,
          template: input,
          savedAt: yield* DateTime.now,
        });
      });

      const updateTemplate = Effect.fn("TrainingService.updateTemplate")(function* (
        userId: UserId,
        id: TemplateId,
        input: NewTemplate,
      ) {
        yield* requireExercises(
          userId,
          input.exercises.map((exercise) => exercise.exerciseId),
        );

        const replaced = yield* store.replaceTemplate(id, {
          userId,
          template: input,
          savedAt: yield* DateTime.now,
        });

        if (Option.isNone(replaced)) {
          return yield* new TemplateNotFoundError({ id });
        }

        return replaced.value;
      });

      const removeTemplate = Effect.fn("TrainingService.removeTemplate")(function* (
        userId: UserId,
        id: TemplateId,
      ) {
        const removed = yield* store.removeTemplate(userId, id);

        if (!removed) {
          return yield* new TemplateNotFoundError({ id });
        }
      });

      const previousPerformance = Effect.fn("TrainingService.previousPerformance")(function* (
        userId: UserId,
        exerciseId: ExerciseId,
      ) {
        yield* requireExercises(userId, [exerciseId]);

        const [latest] = yield* store.findLatestSets(userId, [exerciseId]);

        return Option.map(Option.fromUndefinedOr(latest), toPreviousPerformance);
      });

      const templatePreviousPerformance = Effect.fn("TrainingService.templatePreviousPerformance")(
        function* (userId: UserId, id: TemplateId) {
          const template = yield* store.findTemplate(userId, id);

          if (Option.isNone(template)) {
            return yield* new TemplateNotFoundError({ id });
          }

          const exerciseIds = [
            ...new Set(template.value.exercises.map((exercise) => exercise.exerciseId)),
          ];

          const latest = new Map(
            (yield* store.findLatestSets(userId, exerciseIds)).map((sets) => [
              sets.exerciseId,
              sets,
            ]),
          );

          return exerciseIds.flatMap((exerciseId) => {
            const sets = latest.get(exerciseId);

            return sets === undefined ? [] : [toPreviousPerformance(sets)];
          });
        },
      );

      const logStrengthSession = Effect.fn("TrainingService.logStrengthSession")(function* (
        userId: UserId,
        input: NewStrengthSession,
      ) {
        yield* requireExercises(
          userId,
          input.exercises.map((exercise) => exercise.exerciseId),
        );

        if (input.templateId !== undefined) {
          const template = yield* store.findTemplate(userId, input.templateId);

          if (Option.isNone(template)) {
            return yield* new TemplateNotFoundError({ id: input.templateId });
          }
        }

        return yield* store.insertStrengthSession({
          userId,
          day: input.day,
          startedAt: input.startedAt ?? null,
          endedAt: input.endedAt ?? null,
          templateId: input.templateId ?? null,
          note: input.note ?? null,
          exercises: input.exercises.map((exercise) => ({
            exerciseId: exercise.exerciseId,
            sets: exercise.sets.map((set) => ({
              kind: set.kind ?? "working",
              load: set.load,
              reps: set.reps,
              rir: set.rir ?? null,
            })),
          })),
          loggedAt: yield* DateTime.now,
        });
      });

      const listStrengthSessions = Effect.fn("TrainingService.listStrengthSessions")(function* (
        userId: UserId,
        from: Day,
        to: Day,
      ) {
        return yield* store.listStrengthSessions(userId, from, to);
      });

      const trainingLoad = Effect.fn("TrainingService.trainingLoad")(function* (
        userId: UserId,
        day: Day | undefined,
      ) {
        const week = weekOf(day ?? dayOf(yield* DateTime.now));
        const window = weeksEndingWith(week, PROGRESSION_WEEKS);
        const sessions = yield* store.listStrengthSessions(userId, window.start, window.end);
        const catalog = yield* catalogOf(userId);

        return new TrainingLoad({
          weekStart: week.start,
          weekEnd: week.end,
          weeklyVolume: weeklyVolume(week, sessions, catalog),
          recentSessions: sessions.toSorted(latestFirst).slice(0, RECENT_SESSIONS),
          e1rmProgression: e1rmProgression(sessions, catalog),
        });
      });

      return {
        listExercises,
        createExercise,
        listTemplates,
        createTemplate,
        updateTemplate,
        removeTemplate,
        previousPerformance,
        templatePreviousPerformance,
        logStrengthSession,
        listStrengthSessions,
        trainingLoad,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
