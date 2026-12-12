import type { UserId } from "@body-os/domain/identity/user";
import type { Activity, Day } from "@body-os/domain/telemetry/telemetry";
import type {
  Exercise,
  ExerciseFilter,
  ExerciseId,
  GarminMapping,
  NewExercise,
} from "@body-os/domain/training/exercise";
import { PlannedWorkout, WorkoutTitle } from "@body-os/domain/training/planned-workout";
import type {
  ExternalScheduleId,
  ExternalWorkoutId,
  NewPlannedWorkout,
  PlannedWorkoutId,
  PlannedWorkoutUpdate,
  RecurrenceScope,
  WorkoutSyncStatus,
} from "@body-os/domain/training/planned-workout";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import type {
  DraftConfirmation,
  NewSessionExercise,
  NewStrengthSession,
  SessionExercise,
  StrengthSession,
  StrengthSessionDetails,
  StrengthSessionId,
  WorkoutDraftUpdate,
} from "@body-os/domain/training/strength-session";
import {
  DEFAULT_SYNC_PREFERENCES,
  TrainingSyncSettings,
} from "@body-os/domain/training/sync-settings";
import type { TrainingSyncPreferences } from "@body-os/domain/training/sync-settings";
import type { NewTemplate, Template, TemplateId } from "@body-os/domain/training/template";
import {
  PreviousPerformance,
  TrainingLoad,
  WorkoutConfirmation,
} from "@body-os/domain/training/training-load";
import {
  ExerciseAlreadyMappedError,
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  ExerciseWatchAliasNotFoundError,
  PlannedWorkoutNotFoundError,
  StrengthSessionNotFoundError,
  TemplateNotFoundError,
  WorkoutDraftNotFoundError,
  WorkoutSyncValidationError,
} from "@body-os/domain/training/training.errors";
import type {
  ExerciseWatchAlias,
  ExerciseWatchAliasId,
  NewExerciseWatchAlias,
} from "@body-os/domain/training/watch-alias";
import { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { Context, DateTime, Duration, Effect, Layer, Option, Schema } from "effect";

import { TelemetryStore } from "../telemetry/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";
import { e1rmProgression, topE1rm } from "./e1rm.ts";
import { exerciseProgress } from "./exercise-progress.ts";
import { reduceSetsForRecovery, suggestNextLoadKg } from "./progression.ts";
import { recurrenceDays } from "./recurrence.ts";
import type { TrainingStorageError, WorkoutSyncError } from "./training.errors.ts";
import { TrainingStore } from "./training.store.ts";
import type { LatestSets, StoredPlannedWorkout, WatchWindow } from "./training.store.ts";
import { compileWatchWorkout, watchPayloadHash } from "./watch-workout.ts";
import { addDays, dayOf, weekOf, weeksEndingWith } from "./week.ts";
import { weeklyVolume } from "./weekly-volume.ts";
import { watchExerciseMatcher, workoutDraftFrom } from "./workout-draft.ts";
import type { WatchMatching } from "./workout-draft.ts";
import { WorkoutSyncProvider } from "./workout-sync.provider.ts";
import type { ExternalScheduledWorkout, ScheduledOnWatch } from "./workout-sync.provider.ts";

export const PROGRESSION_WEEKS = 12;

export const RECENT_SESSIONS = 10;

export const DEFAULT_WATCH_PULL_DAYS = 7;

const MISSED_WORKOUT_DAYS_ON_WATCH = 14;

const PUSH_LEASE = Duration.minutes(3);

const AUTO_PUSH_AFTER_WRITE_LIMIT = Duration.seconds(5);

const STRENGTH_ACTIVITY_TYPE = "strength_training";

const SYNC_ERROR_MAX_LENGTH = 500;

export interface WatchPullRequest {
  readonly day?: Day | undefined;
  readonly days?: number | undefined;
}

export interface TrainingServiceApi {
  readonly listExercises: (
    userId: UserId,
    filter?: ExerciseFilter,
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingStorageError>;
  readonly createExercise: (
    userId: UserId,
    input: NewExercise,
  ) => Effect.Effect<Exercise, ExerciseNameTakenError | TrainingStorageError>;
  readonly updateExerciseMapping: (
    userId: UserId,
    id: ExerciseId,
    mapping: GarminMapping,
  ) => Effect.Effect<
    Exercise,
    ExerciseNotFoundError | ExerciseAlreadyMappedError | TrainingStorageError
  >;
  readonly setExerciseFavourite: (
    userId: UserId,
    id: ExerciseId,
    favourite: boolean,
  ) => Effect.Effect<Exercise, ExerciseNotFoundError | TrainingStorageError>;
  readonly listWatchAliases: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<ExerciseWatchAlias>, TrainingStorageError>;
  readonly setWatchAlias: (
    userId: UserId,
    alias: NewExerciseWatchAlias,
  ) => Effect.Effect<ExerciseWatchAlias, ExerciseNotFoundError | TrainingStorageError>;
  readonly removeWatchAlias: (
    userId: UserId,
    id: ExerciseWatchAliasId,
  ) => Effect.Effect<void, ExerciseWatchAliasNotFoundError | TrainingStorageError>;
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
    | ExerciseNotFoundError
    | TemplateNotFoundError
    | PlannedWorkoutNotFoundError
    | TrainingStorageError
  >;
  readonly getStrengthSession: (
    userId: UserId,
    id: StrengthSessionId,
  ) => Effect.Effect<StrengthSession, StrengthSessionNotFoundError | TrainingStorageError>;
  readonly updateStrengthSession: (
    userId: UserId,
    id: StrengthSessionId,
    details: StrengthSessionDetails,
  ) => Effect.Effect<
    StrengthSession,
    StrengthSessionNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly removeStrengthSession: (
    userId: UserId,
    id: StrengthSessionId,
  ) => Effect.Effect<void, StrengthSessionNotFoundError | TrainingStorageError>;
  readonly listWorkoutDrafts: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<StrengthSession>, TrainingStorageError>;
  readonly updateWorkoutDraft: (
    userId: UserId,
    id: StrengthSessionId,
    update: WorkoutDraftUpdate,
  ) => Effect.Effect<
    StrengthSession,
    WorkoutDraftNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly confirmWorkoutDraft: (
    userId: UserId,
    id: StrengthSessionId,
    confirmation: DraftConfirmation,
  ) => Effect.Effect<
    WorkoutConfirmation,
    WorkoutDraftNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly listPlannedWorkouts: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<PlannedWorkout>, TrainingStorageError>;
  readonly createPlannedWorkout: (
    userId: UserId,
    input: NewPlannedWorkout,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    TemplateNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly updatePlannedWorkout: (
    userId: UserId,
    id: PlannedWorkoutId,
    update: PlannedWorkoutUpdate,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    PlannedWorkoutNotFoundError | ExerciseNotFoundError | TrainingStorageError
  >;
  readonly reschedulePlannedWorkout: (
    userId: UserId,
    id: PlannedWorkoutId,
    day: Day,
    scope: RecurrenceScope | undefined,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    PlannedWorkoutNotFoundError | TrainingStorageError
  >;
  readonly removePlannedWorkout: (
    userId: UserId,
    id: PlannedWorkoutId,
    scope: RecurrenceScope | undefined,
  ) => Effect.Effect<void, PlannedWorkoutNotFoundError | TrainingStorageError>;
  readonly applyRecoveryAdjustment: (
    userId: UserId,
    id: PlannedWorkoutId,
  ) => Effect.Effect<PlannedWorkout, PlannedWorkoutNotFoundError | TrainingStorageError>;
  readonly getSyncSettings: (
    userId: UserId,
  ) => Effect.Effect<TrainingSyncSettings, TrainingStorageError>;
  readonly updateSyncSettings: (
    userId: UserId,
    preferences: TrainingSyncPreferences,
  ) => Effect.Effect<TrainingSyncSettings, TrainingStorageError>;
  readonly syncTrainingFromWatch: (
    userId: UserId,
    request: WatchPullRequest,
  ) => Effect.Effect<
    WatchPullSummary,
    WorkoutSyncError | TrainingStorageError | TelemetryStorageError
  >;
  readonly pushWorkoutsToWatch: (
    userId: UserId,
    day: Day | undefined,
  ) => Effect.Effect<WatchPushSummary, WorkoutSyncError | TrainingStorageError>;
  readonly autoPushToWatch: (userId: UserId) => Effect.Effect<void>;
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

const mergeSessionExercises = (
  exercises: ReadonlyArray<SessionExercise>,
): ReadonlyArray<SessionExercise> => {
  const merged: Array<{
    readonly exerciseId: ExerciseId;
    readonly sets: Array<SessionExercise["sets"][number]>;
  }> = [];

  for (const exercise of exercises) {
    const previous = merged.at(-1);

    if (previous !== undefined && previous.exerciseId === exercise.exerciseId) {
      previous.sets.push(...exercise.sets);
    } else {
      merged.push({ exerciseId: exercise.exerciseId, sets: [...exercise.sets] });
    }
  }

  return merged;
};

const toSessionExercises = (
  exercises: ReadonlyArray<NewSessionExercise>,
): ReadonlyArray<SessionExercise> =>
  mergeSessionExercises(
    exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      sets: exercise.sets.map((set) => ({
        kind: set.kind ?? ("working" as const),
        load: set.load,
        reps: set.reps,
        rir: set.rir ?? null,
      })),
    })),
  );

const idsOf = (exercises: ReadonlyArray<{ readonly exerciseId: ExerciseId }>) => [
  ...new Set(exercises.map((exercise) => exercise.exerciseId)),
];

const byExercise = (latest: ReadonlyArray<LatestSets>) =>
  new Map(latest.map((sets) => [sets.exerciseId, sets]));

type OnWatch = Pick<StoredPlannedWorkout, "id" | "garminWorkoutId" | "garminScheduleId">;

const isFinishedOnWatch = (workout: StoredPlannedWorkout) =>
  workout.status !== "planned" &&
  (workout.garminWorkoutId !== null || workout.garminScheduleId !== null);

const laterOf = (left: Day, right: Day) => (left > right ? left : right);

const isWatchStrengthActivity = (activity: Activity) =>
  activity.provider === "garmin" && activity.activityType === STRENGTH_ACTIVITY_TYPE;

const titleOfActivity = (activity: Activity) =>
  Schema.decodeOption(WorkoutTitle)((activity.name ?? "").trim());

export class TrainingService extends Context.Service<TrainingService, TrainingServiceApi>()(
  "body-os/core/training/TrainingService",
  {
    make: Effect.gen(function* () {
      const store = yield* TrainingStore;
      const provider = yield* WorkoutSyncProvider;
      const telemetry = yield* TelemetryStore;

      const byId = (exercises: ReadonlyArray<Exercise>) =>
        new Map(exercises.map((exercise) => [exercise.id, exercise]));

      const catalogOf = (userId: UserId) => store.listExercises(userId).pipe(Effect.map(byId));

      const exercisesOf = (userId: UserId, exerciseIds: ReadonlyArray<ExerciseId>) =>
        store.findExercisesByIds(userId, exerciseIds).pipe(Effect.map(byId));

      const requireExercises = Effect.fn("TrainingService.requireExercises")(function* (
        userId: UserId,
        exerciseIds: ReadonlyArray<ExerciseId>,
      ) {
        const found = yield* exercisesOf(userId, exerciseIds);
        const missing = exerciseIds.find((id) => !found.has(id));

        if (missing !== undefined) {
          return yield* new ExerciseNotFoundError({ id: missing });
        }

        return found;
      });

      const listExercises = Effect.fn("TrainingService.listExercises")(function* (
        userId: UserId,
        filter?: ExerciseFilter,
      ) {
        return yield* store.listExercises(userId, filter);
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
          englishName: input.englishName ?? null,
          garminCategory: input.garminCategory ?? null,
          garminExerciseName: input.garminExerciseName ?? null,
        });

        if (Option.isNone(created)) {
          return yield* new ExerciseNameTakenError({ exerciseName: input.name });
        }

        return created.value;
      });

      const withSuggestedLoads = (
        userId: UserId,
        workouts: ReadonlyArray<StoredPlannedWorkout>,
        catalog: ReadonlyMap<ExerciseId, Exercise>,
      ) =>
        Effect.gen(function* () {
          const exerciseIds = idsOf(workouts.flatMap((workout) => workout.exercises));
          const latest = byExercise(yield* store.findLatestSets(userId, exerciseIds));

          return workouts.map(
            (workout) =>
              new PlannedWorkout({
                ...workout,
                exercises: workout.exercises.map((exercise) => ({
                  ...exercise,
                  suggestedLoadKg: suggestNextLoadKg({
                    ...exercise,
                    previousSets: latest.get(exercise.exerciseId)?.sets ?? [],
                    equipment: catalog.get(exercise.exerciseId)?.equipment ?? null,
                  }),
                })),
              }),
          );
        });

      const toPlannedWorkouts = (userId: UserId, workouts: ReadonlyArray<StoredPlannedWorkout>) =>
        workouts.length === 0
          ? Effect.succeed([])
          : exercisesOf(userId, idsOf(workouts.flatMap((workout) => workout.exercises))).pipe(
              Effect.flatMap((catalog) => withSuggestedLoads(userId, workouts, catalog)),
            );

      const syncSettingsOf = (userId: UserId) =>
        store
          .findSyncSettings(userId)
          .pipe(
            Effect.map(
              Option.getOrElse(
                () => new TrainingSyncSettings({ ...DEFAULT_SYNC_PREFERENCES, updatedAt: null }),
              ),
            ),
          );

      const takeOffWatch = (userId: UserId, workout: OnWatch) =>
        Effect.gen(function* () {
          if (workout.garminScheduleId !== null) {
            yield* provider.unscheduleWorkout(userId, workout.garminScheduleId);
          }

          if (workout.garminWorkoutId !== null) {
            yield* provider.deleteWorkout(userId, workout.garminWorkoutId);
          }

          return true;
        }).pipe(
          Effect.catch((error: WorkoutSyncError) =>
            Effect.logWarning("Planned workout stayed on the watch", {
              userId,
              plannedWorkoutId: workout.id,
              garminWorkoutId: workout.garminWorkoutId,
              error,
            }).pipe(Effect.as(false)),
          ),
        );

      const clearFromWatch = (userId: UserId, workout: StoredPlannedWorkout) =>
        Effect.gen(function* () {
          if (!(yield* takeOffWatch(userId, workout))) {
            return workout;
          }

          const cleared = yield* store.recordWorkoutOffWatch({
            userId,
            id: workout.id,
            garminWorkoutId: workout.garminWorkoutId,
          });

          return Option.getOrElse(cleared, () => workout);
        });

      const sendToWatch = (
        userId: UserId,
        stored: StoredPlannedWorkout,
        workout: PlannedWorkout,
        catalog: ReadonlyMap<ExerciseId, Exercise>,
        calendar: ReadonlyArray<ExternalScheduledWorkout>,
      ) => {
        const compiled = compileWatchWorkout(workout, catalog);
        const syncedPayloadHash = watchPayloadHash(compiled);

        const recordOnWatch = (
          garminWorkoutId: ExternalWorkoutId,
          garminScheduleId: ExternalScheduleId | null,
        ) =>
          Effect.gen(function* () {
            const recorded = yield* store.recordWorkoutSync({
              userId,
              id: stored.id,
              sentVersion: stored.updatedAt,
              garminWorkoutId,
              garminScheduleId,
              syncedPayloadHash,
              syncStatus: garminScheduleId === null ? "dirty" : "synced",
              syncedAt: yield* DateTime.now,
            });

            if (Option.isNone(recorded)) {
              yield* takeOffWatch(userId, { id: stored.id, garminWorkoutId, garminScheduleId });
            }

            return recorded;
          });

        const create = provider.createWorkout(userId, compiled).pipe(
          Effect.flatMap(({ externalWorkoutId }) =>
            recordOnWatch(externalWorkoutId, null).pipe(
              Effect.map(Option.map(() => externalWorkoutId)),
            ),
          ),
          Effect.uninterruptible,
        );

        const sendNew = Effect.gen(function* () {
          const created = yield* create;

          if (Option.isNone(created)) {
            return Option.none<StoredPlannedWorkout>();
          }

          const externalWorkoutId = created.value;
          const scheduled = yield* provider.scheduleWorkout(userId, externalWorkoutId, stored.day);

          if (Option.isNone(scheduled)) {
            return yield* new WorkoutSyncValidationError({
              operation: "scheduleWorkout",
              reason: `Garmin Connect does not know workout ${externalWorkoutId} it just created`,
            });
          }

          return yield* recordOnWatch(externalWorkoutId, scheduled.value.externalScheduleId);
        });

        const refresh = (garminWorkoutId: ExternalWorkoutId) =>
          Effect.gen(function* () {
            if (
              syncedPayloadHash !== stored.syncedPayloadHash &&
              (yield* provider.updateWorkout(userId, garminWorkoutId, compiled)) === "notFound"
            ) {
              return Option.none<ScheduledOnWatch>();
            }

            const onItsDay = calendar.filter((entry) => entry.day === stored.day);

            const scheduled =
              onItsDay.find((entry) => entry.externalScheduleId === stored.garminScheduleId) ??
              onItsDay.find((entry) => entry.externalWorkoutId === garminWorkoutId);

            if (
              stored.garminScheduleId !== null &&
              stored.garminScheduleId !== scheduled?.externalScheduleId
            ) {
              yield* provider.unscheduleWorkout(userId, stored.garminScheduleId);
            }

            return scheduled === undefined
              ? yield* provider.scheduleWorkout(userId, garminWorkoutId, stored.day)
              : Option.some<ScheduledOnWatch>(scheduled);
          });

        return Effect.gen(function* () {
          const { garminWorkoutId } = stored;

          if (garminWorkoutId === null) {
            return yield* sendNew;
          }

          const refreshed = yield* refresh(garminWorkoutId);

          if (Option.isSome(refreshed)) {
            return yield* recordOnWatch(garminWorkoutId, refreshed.value.externalScheduleId);
          }

          yield* store.recordWorkoutOffWatch({ userId, id: stored.id, garminWorkoutId });

          return yield* sendNew;
        }).pipe(
          Effect.catchTag("WorkoutSyncValidationError", ({ reason }) =>
            store.recordWorkoutSyncFailure({
              userId,
              id: stored.id,
              sentVersion: stored.updatedAt,
              syncError: reason.slice(0, SYNC_ERROR_MAX_LENGTH) || "Garmin refused the workout",
            }),
          ),
        );
      };

      const sendAllToWatch = (
        userId: UserId,
        workouts: ReadonlyArray<StoredPlannedWorkout>,
        { from, to }: WatchWindow,
      ) =>
        Effect.gen(function* () {
          const calendar = yield* provider.listCalendarWorkouts(userId, from, to);

          const catalog = yield* exercisesOf(
            userId,
            idsOf(workouts.flatMap((workout) => workout.exercises)),
          );

          const planned = yield* withSuggestedLoads(userId, workouts, catalog);

          const sent = yield* Effect.forEach(workouts, (stored, index) => {
            const workout = planned[index];

            return workout === undefined
              ? Effect.succeedNone
              : sendToWatch(userId, stored, workout, catalog, calendar);
          });

          return yield* withSuggestedLoads(userId, sent.flatMap(Option.toArray), catalog);
        });

      const whilePushing = <A, E>(userId: UserId, push: Effect.Effect<A, E>) =>
        Effect.acquireUseRelease(
          store.acquirePushLease(userId, Duration.toMillis(PUSH_LEASE)),
          Option.match({
            onNone: () =>
              Effect.logInfo("Another push to the watch is running", { userId }).pipe(
                Effect.as(Option.none<A>()),
              ),
            onSome: () => Effect.asSome(push),
          }),
          Option.match({
            onNone: () => Effect.void,
            onSome: (lockedUntil) =>
              store
                .releasePushLease(userId, lockedUntil)
                .pipe(
                  Effect.catchTag("TrainingStorageError", (error) =>
                    Effect.logWarning("Push lease was left to expire", { userId, error }),
                  ),
                ),
          }),
        );

      const push = (userId: UserId, day: Day | undefined, trigger: "asked" | "automatic") =>
        Effect.gen(function* () {
          const { horizonDays } = yield* syncSettingsOf(userId);
          const today = dayOf(yield* DateTime.now);
          const from = day ?? today;
          const sent: WatchWindow = { from, to: addDays(from, horizonDays - 1) };

          const kept: WatchWindow = {
            from: addDays(today, -MISSED_WORKOUT_DAYS_ON_WATCH),
            to: laterOf(sent.to, addDays(today, horizonDays - 1)),
          };

          const pushed = yield* whilePushing(
            userId,
            Effect.gen(function* () {
              yield* Effect.forEach(
                yield* store.listWorkoutsToTakeOffWatch(userId, kept),
                (workout) => clearFromWatch(userId, workout),
                { discard: true },
              );

              const upcoming = yield* store.listPlannedWorkouts(userId, sent.from, sent.to);

              const waiting = upcoming.filter(
                (workout) => workout.status === "planned" && workout.syncStatus !== "synced",
              );

              return trigger === "automatic" && waiting.length === 0
                ? []
                : yield* sendAllToWatch(userId, waiting, sent);
            }),
          );

          const plannedWorkouts = Option.getOrElse(pushed, () => []);

          const countOf = (syncStatus: WorkoutSyncStatus) =>
            plannedWorkouts.filter((workout) => workout.syncStatus === syncStatus).length;

          return new WatchPushSummary({
            ...sent,
            pushed: countOf("synced"),
            failed: countOf("failed"),
            plannedWorkouts,
          });
        });

      const pushIfEnabled = (userId: UserId, limit: Duration.Duration) =>
        Effect.gen(function* () {
          const { autoPushEnabled } = yield* syncSettingsOf(userId);

          if (!autoPushEnabled) {
            return false;
          }

          yield* push(userId, undefined, "automatic").pipe(Effect.timeout(limit));

          return true;
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Planned workouts were not sent to the watch",
              { userId },
              cause,
            ).pipe(Effect.as(true)),
          ),
        );

      const maybeAutoPush = (userId: UserId) => pushIfEnabled(userId, AUTO_PUSH_AFTER_WRITE_LIMIT);

      const afterAutoPush = (userId: UserId, written: ReadonlyArray<StoredPlannedWorkout>) =>
        Effect.gen(function* () {
          const attempted = yield* maybeAutoPush(userId);
          const days = written.map((workout) => workout.day).toSorted();
          const [first] = days;
          const last = days.at(-1);

          if (!attempted || first === undefined || last === undefined) {
            return yield* toPlannedWorkouts(userId, written);
          }

          const ids = new Set(written.map((workout) => workout.id));
          const current = yield* store.listPlannedWorkouts(userId, first, last);

          return yield* toPlannedWorkouts(
            userId,
            current.filter((workout) => ids.has(workout.id)),
          );
        });

      const updateExerciseMapping = Effect.fn("TrainingService.updateExerciseMapping")(function* (
        userId: UserId,
        id: ExerciseId,
        mapping: GarminMapping,
      ) {
        const exercise = (yield* exercisesOf(userId, [id])).get(id);

        if (exercise === undefined) {
          return yield* new ExerciseNotFoundError({ id });
        }

        if (exercise.builtIn) {
          return yield* new ExerciseAlreadyMappedError({ id });
        }

        const changedAt = yield* DateTime.now;

        const updated = yield* store.updateExerciseMapping({
          userId,
          id,
          mapping,
          today: dayOf(changedAt),
          changedAt,
        });

        if (Option.isNone(updated)) {
          return yield* new ExerciseNotFoundError({ id });
        }

        yield* maybeAutoPush(userId);

        return updated.value;
      });

      const setExerciseFavourite = Effect.fn("TrainingService.setExerciseFavourite")(function* (
        userId: UserId,
        id: ExerciseId,
        favourite: boolean,
      ) {
        const exercise = yield* store.setExerciseFavourite(userId, id, favourite);

        if (Option.isNone(exercise)) {
          return yield* new ExerciseNotFoundError({ id });
        }

        return exercise.value;
      });

      const listWatchAliases = Effect.fn("TrainingService.listWatchAliases")(function* (
        userId: UserId,
      ) {
        return yield* store.listWatchAliases(userId);
      });

      const setWatchAlias = Effect.fn("TrainingService.setWatchAlias")(function* (
        userId: UserId,
        alias: NewExerciseWatchAlias,
      ) {
        yield* requireExercises(userId, [alias.exerciseId]);

        return yield* store.saveWatchAlias(userId, alias);
      });

      const removeWatchAlias = Effect.fn("TrainingService.removeWatchAlias")(function* (
        userId: UserId,
        id: ExerciseWatchAliasId,
      ) {
        const removed = yield* store.removeWatchAlias(userId, id);

        if (!removed) {
          return yield* new ExerciseWatchAliasNotFoundError({ id });
        }
      });

      const listTemplates = Effect.fn("TrainingService.listTemplates")(function* (userId: UserId) {
        return yield* store.listTemplates(userId);
      });

      const createTemplate = Effect.fn("TrainingService.createTemplate")(function* (
        userId: UserId,
        input: NewTemplate,
      ) {
        yield* requireExercises(userId, idsOf(input.exercises));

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
        yield* requireExercises(userId, idsOf(input.exercises));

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

          const exerciseIds = idsOf(template.value.exercises);
          const latest = byExercise(yield* store.findLatestSets(userId, exerciseIds));

          return exerciseIds.flatMap((exerciseId) => {
            const sets = latest.get(exerciseId);

            return sets === undefined ? [] : [toPreviousPerformance(sets)];
          });
        },
      );

      const requireTemplate = (userId: UserId, id: TemplateId | undefined) =>
        Effect.gen(function* () {
          if (id === undefined) {
            return undefined;
          }

          const template = yield* store.findTemplate(userId, id);

          if (Option.isNone(template)) {
            return yield* new TemplateNotFoundError({ id });
          }

          return template.value;
        });

      const requirePlannedWorkout = (userId: UserId, id: PlannedWorkoutId) =>
        Effect.gen(function* () {
          const workout = yield* store.findPlannedWorkout(userId, id);

          if (Option.isNone(workout)) {
            return yield* new PlannedWorkoutNotFoundError({ id });
          }

          return workout.value;
        });

      const logStrengthSession = Effect.fn("TrainingService.logStrengthSession")(function* (
        userId: UserId,
        input: NewStrengthSession,
      ) {
        yield* requireExercises(userId, idsOf(input.exercises));

        const template = yield* requireTemplate(userId, input.templateId);

        const planned =
          input.plannedWorkoutId === undefined
            ? undefined
            : yield* requirePlannedWorkout(userId, input.plannedWorkoutId);

        const logged = yield* store.insertStrengthSession({
          userId,
          day: input.day,
          startedAt: input.startedAt ?? null,
          endedAt: input.endedAt ?? null,
          templateId: input.templateId ?? planned?.templateId ?? null,
          plannedWorkoutId: input.plannedWorkoutId ?? null,
          titleSnapshot:
            planned?.title ?? (template === undefined ? null : WorkoutTitle.make(template.name)),
          source: input.source ?? "manual",
          note: input.note ?? null,
          perceivedExertion: input.perceivedExertion ?? null,
          exercises: toSessionExercises(input.exercises),
          loggedAt: yield* DateTime.now,
        });

        yield* maybeAutoPush(userId);

        return logged;
      });

      const getStrengthSession = Effect.fn("TrainingService.getStrengthSession")(function* (
        userId: UserId,
        id: StrengthSessionId,
      ) {
        const session = yield* store.findStrengthSession(userId, id);

        if (Option.isNone(session)) {
          return yield* new StrengthSessionNotFoundError({ id });
        }

        return session.value;
      });

      const updateStrengthSession = Effect.fn("TrainingService.updateStrengthSession")(function* (
        userId: UserId,
        id: StrengthSessionId,
        details: StrengthSessionDetails,
      ) {
        yield* requireExercises(userId, idsOf(details.exercises));

        const replaced = yield* store.replaceStrengthSession(id, {
          userId,
          day: details.day,
          startedAt: details.startedAt ?? null,
          endedAt: details.endedAt ?? null,
          note: details.note ?? null,
          perceivedExertion: details.perceivedExertion ?? null,
          exercises: toSessionExercises(details.exercises),
          savedAt: yield* DateTime.now,
        });

        if (Option.isNone(replaced)) {
          return yield* new StrengthSessionNotFoundError({ id });
        }

        return replaced.value;
      });

      const removeStrengthSession = Effect.fn("TrainingService.removeStrengthSession")(function* (
        userId: UserId,
        id: StrengthSessionId,
      ) {
        const removed = yield* store.removeStrengthSession(userId, id, yield* DateTime.now);

        if (!removed) {
          return yield* new StrengthSessionNotFoundError({ id });
        }

        yield* maybeAutoPush(userId);
      });

      const listWorkoutDrafts = Effect.fn("TrainingService.listWorkoutDrafts")(function* (
        userId: UserId,
      ) {
        return yield* store.listWorkoutDrafts(userId);
      });

      const updateWorkoutDraft = Effect.fn("TrainingService.updateWorkoutDraft")(function* (
        userId: UserId,
        id: StrengthSessionId,
        update: WorkoutDraftUpdate,
      ) {
        const found = yield* store.findStrengthSession(userId, id);

        if (Option.isNone(found) || found.value.status !== "draft") {
          return yield* new WorkoutDraftNotFoundError({ id });
        }

        const draft = found.value;
        const { detectedExercises, issues } = update.draftReview;

        const referenced = [
          ...new Set([
            ...detectedExercises.flatMap((entry) =>
              entry.exerciseId === null ? [] : [entry.exerciseId],
            ),
            ...issues.flatMap((issue) =>
              DraftIssue.guards.SkippedPlannedExercise(issue) ? [issue.exerciseId] : [],
            ),
          ]),
        ];

        yield* requireExercises(userId, referenced);

        const exercises = mergeSessionExercises(
          detectedExercises.flatMap((entry) =>
            entry.exerciseId === null || entry.sets.length === 0
              ? []
              : [{ exerciseId: entry.exerciseId, sets: entry.sets }],
          ),
        );

        const saved = yield* store.replaceWorkoutDraft(id, {
          userId,
          exercises,
          perceivedExertion:
            update.perceivedExertion === undefined
              ? draft.perceivedExertion
              : update.perceivedExertion,
          note: update.note === undefined ? draft.note : update.note,
          draftReview: update.draftReview,
        });

        if (Option.isNone(saved)) {
          return yield* new WorkoutDraftNotFoundError({ id });
        }

        return saved.value;
      });

      const confirmWorkoutDraft = Effect.fn("TrainingService.confirmWorkoutDraft")(function* (
        userId: UserId,
        id: StrengthSessionId,
        confirmation: DraftConfirmation,
      ) {
        const found = yield* store.findStrengthSession(userId, id);

        if (Option.isNone(found) || found.value.status !== "draft") {
          return yield* new WorkoutDraftNotFoundError({ id });
        }

        const draft = found.value;
        const aliases = confirmation.rememberAliases ?? [];
        const exerciseIds = idsOf(confirmation.exercises);

        const catalog = yield* requireExercises(userId, [...exerciseIds, ...idsOf(aliases)]);

        const confirmed = yield* store.confirmWorkoutDraft(id, {
          userId,
          exercises: toSessionExercises(confirmation.exercises),
          perceivedExertion:
            confirmation.perceivedExertion === undefined
              ? draft.perceivedExertion
              : confirmation.perceivedExertion,
          note: confirmation.note ?? null,
          aliases,
          confirmedAt: yield* DateTime.now,
        });

        if (Option.isNone(confirmed)) {
          return yield* new WorkoutDraftNotFoundError({ id });
        }

        const planned =
          draft.plannedWorkoutId === null
            ? Option.none<StoredPlannedWorkout>()
            : yield* store.findPlannedWorkout(userId, draft.plannedWorkoutId);

        yield* maybeAutoPush(userId);

        return new WorkoutConfirmation({
          ...confirmed.value,
          progress: exerciseProgress({
            performed: confirmed.value.strengthSession.exercises,
            before: byExercise(yield* store.findLatestSetsBefore(userId, exerciseIds, draft.day)),
            latest: byExercise(yield* store.findLatestSets(userId, exerciseIds)),
            targets: Option.match(planned, {
              onNone: () => [],
              onSome: (workout) => workout.exercises,
            }),
            catalog,
          }),
        });
      });

      const listPlannedWorkouts = Effect.fn("TrainingService.listPlannedWorkouts")(function* (
        userId: UserId,
        from: Day,
        to: Day,
      ) {
        return yield* toPlannedWorkouts(userId, yield* store.listPlannedWorkouts(userId, from, to));
      });

      const createPlannedWorkout = Effect.fn("TrainingService.createPlannedWorkout")(function* (
        userId: UserId,
        input: NewPlannedWorkout,
      ) {
        const template = yield* requireTemplate(userId, input.templateId);

        const title =
          input.title ?? (template === undefined ? undefined : WorkoutTitle.make(template.name));

        const exercises = input.exercises ?? template?.exercises;

        if (title === undefined || exercises === undefined) {
          return yield* Effect.die(
            new Error("A new Planned Workout has neither a Template nor a title and Exercises"),
          );
        }

        yield* requireExercises(userId, idsOf(exercises));

        const { autoPushEnabled } = yield* syncSettingsOf(userId);

        const created = yield* store.insertPlannedWorkouts({
          userId,
          days: recurrenceDays(input.day, input.repeat),
          recurrence: input.repeat ?? null,
          title,
          templateId: input.templateId ?? null,
          note: input.note ?? null,
          exercises,
          syncStatus: autoPushEnabled ? "pending" : "not_synced",
          savedAt: yield* DateTime.now,
        });

        return yield* afterAutoPush(userId, created);
      });

      const updatePlannedWorkout = Effect.fn("TrainingService.updatePlannedWorkout")(function* (
        userId: UserId,
        id: PlannedWorkoutId,
        update: PlannedWorkoutUpdate,
      ) {
        yield* requireExercises(userId, idsOf(update.exercises));

        const updated = yield* store.updatePlannedWorkouts({
          userId,
          id,
          scope: update.scope ?? "single",
          title: update.title,
          note: update.note ?? null,
          exercises: update.exercises,
          status: update.status ?? null,
          savedAt: yield* DateTime.now,
        });

        if (updated.length === 0) {
          return yield* new PlannedWorkoutNotFoundError({ id });
        }

        const current = yield* Effect.forEach(updated, (workout) =>
          isFinishedOnWatch(workout) ? clearFromWatch(userId, workout) : Effect.succeed(workout),
        );

        return yield* afterAutoPush(userId, current);
      });

      const reschedulePlannedWorkout = Effect.fn("TrainingService.reschedulePlannedWorkout")(
        function* (
          userId: UserId,
          id: PlannedWorkoutId,
          day: Day,
          scope: RecurrenceScope | undefined,
        ) {
          const moved = yield* store.reschedulePlannedWorkouts({
            userId,
            id,
            day,
            scope: scope ?? "single",
            savedAt: yield* DateTime.now,
          });

          if (moved.length === 0) {
            return yield* new PlannedWorkoutNotFoundError({ id });
          }

          return yield* afterAutoPush(userId, moved);
        },
      );

      const removePlannedWorkout = Effect.fn("TrainingService.removePlannedWorkout")(function* (
        userId: UserId,
        id: PlannedWorkoutId,
        scope: RecurrenceScope | undefined,
      ) {
        const removed = yield* store.removePlannedWorkouts({
          userId,
          id,
          scope: scope ?? "single",
        });

        if (removed.length === 0) {
          return yield* new PlannedWorkoutNotFoundError({ id });
        }

        yield* Effect.forEach(removed, (workout) => takeOffWatch(userId, workout), {
          discard: true,
        });
        yield* maybeAutoPush(userId);
      });

      const applyRecoveryAdjustment = Effect.fn("TrainingService.applyRecoveryAdjustment")(
        function* (userId: UserId, id: PlannedWorkoutId) {
          const workout = yield* requirePlannedWorkout(userId, id);

          const adjusted = workout.adjustedForRecovery
            ? workout
            : yield* store
                .adjustPlannedWorkoutForRecovery({
                  userId,
                  id,
                  exercises: workout.exercises.map((exercise) => ({
                    ...exercise,
                    targetSets: reduceSetsForRecovery(exercise.targetSets),
                  })),
                  savedAt: yield* DateTime.now,
                })
                .pipe(
                  Effect.flatMap(
                    Option.match({
                      onNone: () => requirePlannedWorkout(userId, id),
                      onSome: Effect.succeed,
                    }),
                  ),
                );

          const [current] = yield* afterAutoPush(userId, [adjusted]);

          return current ?? (yield* new PlannedWorkoutNotFoundError({ id }));
        },
      );

      const getSyncSettings = Effect.fn("TrainingService.getSyncSettings")(function* (
        userId: UserId,
      ) {
        return yield* syncSettingsOf(userId);
      });

      const updateSyncSettings = Effect.fn("TrainingService.updateSyncSettings")(function* (
        userId: UserId,
        preferences: TrainingSyncPreferences,
      ) {
        return yield* store.saveSyncSettings(userId, preferences, yield* DateTime.now);
      });

      const onlyPlannedOn = (userId: UserId, day: Day) =>
        store.listPlannedWorkouts(userId, day, day).pipe(
          Effect.map((workouts) => {
            const [only, ...others] = workouts.filter((workout) => workout.status === "planned");

            return others.length === 0 ? Option.fromUndefinedOr(only) : Option.none();
          }),
        );

      const draftFromActivity = (userId: UserId, activity: Activity, matching: WatchMatching) =>
        Effect.gen(function* () {
          const recorded = yield* provider.readActivityStrengthData(
            userId,
            activity.externalActivityId,
          );

          if (recorded === null || recorded.sets.length === 0) {
            return Option.none<StrengthSession>();
          }

          const planned =
            recorded.externalWorkoutId === null
              ? yield* onlyPlannedOn(userId, activity.day)
              : yield* store.findPlannedWorkoutOnWatch(userId, recorded.externalWorkoutId);

          const workout = Option.getOrNull(planned);

          return yield* store.insertWorkoutDraft({
            userId,
            day: activity.day,
            startedAt: activity.startedAt,
            endedAt: activity.endedAt,
            templateId: workout?.templateId ?? null,
            plannedWorkoutId: workout?.id ?? null,
            titleSnapshot: workout?.title ?? Option.getOrNull(titleOfActivity(activity)),
            source: "garmin",
            note: null,
            perceivedExertion: recorded.perceivedExertion,
            telemetryActivityId: activity.id,
            ...workoutDraftFrom(recorded.sets, matching, workout?.exercises ?? []),
            loggedAt: yield* DateTime.now,
          });
        }).pipe(
          Effect.catchTag("WorkoutSyncValidationError", (error) =>
            Effect.logWarning("Strength activity could not be read from the watch", {
              userId,
              activityId: activity.id,
              error,
            }).pipe(Effect.as(Option.none<StrengthSession>())),
          ),
        );

      const syncTrainingFromWatch = Effect.fn("TrainingService.syncTrainingFromWatch")(function* (
        userId: UserId,
        request: WatchPullRequest,
      ) {
        const to = request.day ?? dayOf(yield* DateTime.now);
        const from = addDays(to, 1 - (request.days ?? DEFAULT_WATCH_PULL_DAYS));
        const recorded = yield* telemetry.listActivities(userId, { from, to });
        const activities = recorded.filter(isWatchStrengthActivity);

        const imported = new Set(
          yield* store.listImportedActivityIds(
            userId,
            activities.map((activity) => activity.id),
          ),
        );

        const waiting = activities.filter((activity) => !imported.has(activity.id));

        if (waiting.length === 0) {
          return new WatchPullSummary({ from, to, drafts: [], skippedActivities: 0 });
        }

        const catalog = yield* catalogOf(userId);
        const match = watchExerciseMatcher(catalog, yield* store.listWatchAliases(userId));

        const results = yield* Effect.forEach(waiting, (activity) =>
          draftFromActivity(userId, activity, { catalog, match }),
        );

        const drafts = results.flatMap(Option.toArray);

        return new WatchPullSummary({
          from,
          to,
          drafts,
          skippedActivities: waiting.length - drafts.length,
        });
      });

      const pushWorkoutsToWatch = Effect.fn("TrainingService.pushWorkoutsToWatch")(function* (
        userId: UserId,
        day: Day | undefined,
      ) {
        return yield* push(userId, day, "asked");
      });

      const autoPushToWatch = Effect.fn("TrainingService.autoPushToWatch")(function* (
        userId: UserId,
      ) {
        yield* pushIfEnabled(userId, PUSH_LEASE);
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
        updateExerciseMapping,
        setExerciseFavourite,
        listWatchAliases,
        setWatchAlias,
        removeWatchAlias,
        listTemplates,
        createTemplate,
        updateTemplate,
        removeTemplate,
        previousPerformance,
        templatePreviousPerformance,
        logStrengthSession,
        getStrengthSession,
        updateStrengthSession,
        removeStrengthSession,
        listWorkoutDrafts,
        updateWorkoutDraft,
        confirmWorkoutDraft,
        listPlannedWorkouts,
        createPlannedWorkout,
        updatePlannedWorkout,
        reschedulePlannedWorkout,
        removePlannedWorkout,
        applyRecoveryAdjustment,
        getSyncSettings,
        updateSyncSettings,
        syncTrainingFromWatch,
        pushWorkoutsToWatch,
        autoPushToWatch,
        listStrengthSessions,
        trainingLoad,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
