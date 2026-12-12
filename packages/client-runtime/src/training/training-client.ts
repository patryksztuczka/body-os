import { Api } from "@body-os/domain/api";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import type {
  Exercise,
  ExerciseFilter,
  ExerciseId,
  GarminMapping,
  NewExercise,
} from "@body-os/domain/training/exercise";
import type {
  NewPlannedWorkout,
  PlannedWorkout,
  PlannedWorkoutId,
  PlannedWorkoutUpdate,
  RecurrenceScope,
} from "@body-os/domain/training/planned-workout";
import type {
  DraftConfirmation,
  NewStrengthSession,
  StrengthSession,
  StrengthSessionDetails,
  StrengthSessionId,
  WorkoutDraftUpdate,
} from "@body-os/domain/training/strength-session";
import type {
  TrainingSyncPreferences,
  TrainingSyncSettings,
} from "@body-os/domain/training/sync-settings";
import type { NewTemplate, Template, TemplateId } from "@body-os/domain/training/template";
import type {
  PreviousPerformance,
  TrainingLoad,
  WorkoutConfirmation,
} from "@body-os/domain/training/training-load";
import type {
  ExerciseAlreadyMappedError,
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  ExerciseWatchAliasNotFoundError,
  PlannedWorkoutNotFoundError,
  StrengthSessionNotFoundError,
  TemplateNotFoundError,
  WorkoutDraftNotFoundError,
  WorkoutSyncAuthError,
  WorkoutSyncUnavailableError,
  WorkoutSyncValidationError,
} from "@body-os/domain/training/training.errors";
import type {
  ExerciseWatchAlias,
  ExerciseWatchAliasId,
  NewExerciseWatchAlias,
} from "@body-os/domain/training/watch-alias";
import type { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { Context, Effect, Layer, Option, Predicate } from "effect";
import type { HttpClientError } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TrainingProtocolError, TrainingUnavailableError } from "./training-client.errors.ts";

export type TrainingClientError =
  | TrainingUnavailableError
  | TrainingProtocolError
  | UnauthorizedError;

export type WorkoutSyncError =
  | WorkoutSyncUnavailableError
  | WorkoutSyncAuthError
  | WorkoutSyncValidationError;

export type ExerciseMappingChange = { readonly id: ExerciseId } & GarminMapping;

export type ExerciseFavouriteChange = {
  readonly id: ExerciseId;
  readonly favourite: boolean;
};

export type TemplateUpdate = { readonly id: TemplateId } & NewTemplate;

export type PlannedWorkoutChange = { readonly id: PlannedWorkoutId } & PlannedWorkoutUpdate;

export type PlannedWorkoutMove = {
  readonly id: PlannedWorkoutId;
  readonly day: Day;
  readonly scope?: RecurrenceScope;
};

export type PlannedWorkoutRemoval = {
  readonly id: PlannedWorkoutId;
  readonly scope?: RecurrenceScope;
};

export type StrengthSessionChange = { readonly id: StrengthSessionId } & StrengthSessionDetails;

export type WorkoutDraftChange = { readonly id: StrengthSessionId } & WorkoutDraftUpdate;

export type WorkoutDraftConfirmation = { readonly id: StrengthSessionId } & DraftConfirmation;

export type WatchPull = { readonly day?: Day; readonly days?: number };

export type WatchPush = { readonly day?: Day };

export interface TrainingClientApi {
  readonly listExercises: (
    filter?: ExerciseFilter,
  ) => Effect.Effect<ReadonlyArray<Exercise>, TrainingClientError>;
  readonly createExercise: (
    exercise: NewExercise,
  ) => Effect.Effect<Exercise, ExerciseNameTakenError | TrainingClientError>;
  readonly updateExerciseMapping: (
    change: ExerciseMappingChange,
  ) => Effect.Effect<
    Exercise,
    ExerciseNotFoundError | ExerciseAlreadyMappedError | TrainingClientError
  >;
  readonly setExerciseFavourite: (
    change: ExerciseFavouriteChange,
  ) => Effect.Effect<Exercise, ExerciseNotFoundError | TrainingClientError>;
  readonly listWatchAliases: Effect.Effect<ReadonlyArray<ExerciseWatchAlias>, TrainingClientError>;
  readonly setWatchAlias: (
    alias: NewExerciseWatchAlias,
  ) => Effect.Effect<ExerciseWatchAlias, ExerciseNotFoundError | TrainingClientError>;
  readonly removeWatchAlias: (
    id: ExerciseWatchAliasId,
  ) => Effect.Effect<void, ExerciseWatchAliasNotFoundError | TrainingClientError>;
  readonly listTemplates: Effect.Effect<ReadonlyArray<Template>, TrainingClientError>;
  readonly createTemplate: (
    template: NewTemplate,
  ) => Effect.Effect<Template, ExerciseNotFoundError | TrainingClientError>;
  readonly updateTemplate: (
    template: TemplateUpdate,
  ) => Effect.Effect<Template, TemplateNotFoundError | ExerciseNotFoundError | TrainingClientError>;
  readonly removeTemplate: (
    id: TemplateId,
  ) => Effect.Effect<void, TemplateNotFoundError | TrainingClientError>;
  readonly listPlannedWorkouts: (
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<PlannedWorkout>, TrainingClientError>;
  readonly createPlannedWorkout: (
    workout: NewPlannedWorkout,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    TemplateNotFoundError | ExerciseNotFoundError | TrainingClientError
  >;
  readonly updatePlannedWorkout: (
    change: PlannedWorkoutChange,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    PlannedWorkoutNotFoundError | ExerciseNotFoundError | TrainingClientError
  >;
  readonly reschedulePlannedWorkout: (
    move: PlannedWorkoutMove,
  ) => Effect.Effect<
    ReadonlyArray<PlannedWorkout>,
    PlannedWorkoutNotFoundError | TrainingClientError
  >;
  readonly removePlannedWorkout: (
    removal: PlannedWorkoutRemoval,
  ) => Effect.Effect<void, PlannedWorkoutNotFoundError | TrainingClientError>;
  readonly applyRecoveryAdjustment: (
    id: PlannedWorkoutId,
  ) => Effect.Effect<PlannedWorkout, PlannedWorkoutNotFoundError | TrainingClientError>;
  readonly getPreviousPerformance: (
    exerciseId: ExerciseId,
  ) => Effect.Effect<
    Option.Option<PreviousPerformance>,
    ExerciseNotFoundError | TrainingClientError
  >;
  readonly getTemplatePreviousPerformance: (
    id: TemplateId,
  ) => Effect.Effect<
    ReadonlyArray<PreviousPerformance>,
    TemplateNotFoundError | TrainingClientError
  >;
  readonly logStrengthSession: (
    session: NewStrengthSession,
  ) => Effect.Effect<
    StrengthSession,
    | ExerciseNotFoundError
    | TemplateNotFoundError
    | PlannedWorkoutNotFoundError
    | TrainingClientError
  >;
  readonly getStrengthSession: (
    id: StrengthSessionId,
  ) => Effect.Effect<StrengthSession, StrengthSessionNotFoundError | TrainingClientError>;
  readonly updateStrengthSession: (
    change: StrengthSessionChange,
  ) => Effect.Effect<
    StrengthSession,
    StrengthSessionNotFoundError | ExerciseNotFoundError | TrainingClientError
  >;
  readonly removeStrengthSession: (
    id: StrengthSessionId,
  ) => Effect.Effect<void, StrengthSessionNotFoundError | TrainingClientError>;
  readonly listWorkoutDrafts: Effect.Effect<ReadonlyArray<StrengthSession>, TrainingClientError>;
  readonly updateWorkoutDraft: (
    change: WorkoutDraftChange,
  ) => Effect.Effect<
    StrengthSession,
    WorkoutDraftNotFoundError | ExerciseNotFoundError | TrainingClientError
  >;
  readonly confirmWorkoutDraft: (
    confirmation: WorkoutDraftConfirmation,
  ) => Effect.Effect<
    WorkoutConfirmation,
    WorkoutDraftNotFoundError | ExerciseNotFoundError | TrainingClientError
  >;
  readonly getTrainingLoad: (
    day: Option.Option<Day>,
  ) => Effect.Effect<TrainingLoad, TrainingClientError>;
  readonly getSyncSettings: Effect.Effect<TrainingSyncSettings, TrainingClientError>;
  readonly updateSyncSettings: (
    preferences: TrainingSyncPreferences,
  ) => Effect.Effect<TrainingSyncSettings, TrainingClientError>;
  readonly syncTrainingFromWatch: (
    pull: WatchPull,
  ) => Effect.Effect<WatchPullSummary, WorkoutSyncError | TrainingClientError>;
  readonly pushWorkoutsToWatch: (
    push: WatchPush,
  ) => Effect.Effect<WatchPushSummary, WorkoutSyncError | TrainingClientError>;
}

export class TrainingClient extends Context.Service<TrainingClient, TrainingClientApi>()(
  "body-os/client-runtime/training/TrainingClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new TrainingUnavailableError({ reason: error.message }));

const notUnderstood = (error: { readonly message: string }) =>
  Effect.fail(new TrainingProtocolError({ reason: error.message }));

const REFUSED_PAYLOAD_STATUSES: ReadonlySet<number> = new Set([400, 413, 422]);

const isNotUnderstood = ({ reason, response }: HttpClientError.HttpClientError) =>
  response === undefined
    ? Predicate.isTagged(reason, "EncodeError")
    : response.status < 300 || REFUSED_PAYLOAD_STATUSES.has(response.status);

const transportFailures = {
  HttpClientError: (
    error: HttpClientError.HttpClientError,
  ): Effect.Effect<never, TrainingProtocolError | TrainingUnavailableError> =>
    isNotUnderstood(error) ? notUnderstood(error) : unavailable(error),
  SchemaError: notUnderstood,
  AuthenticationUnavailableError: unavailable,
} as const;

export const TrainingHttpClientLayer = Layer.effect(
  TrainingClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const { training } = yield* HttpApiClient.make(Api, { baseUrl: origin });

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const listExercises = Effect.fn("TrainingClient.listExercises")(function* (
      filter: ExerciseFilter = {},
    ) {
      const { exercises } = yield* training
        .listExercises({ query: filter })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return exercises;
    });

    const createExercise = Effect.fn("TrainingClient.createExercise")(function* (
      exercise: NewExercise,
    ) {
      return yield* training
        .createExercise({ payload: exercise })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const updateExerciseMapping = Effect.fn("TrainingClient.updateExerciseMapping")(function* ({
      id,
      ...mapping
    }: ExerciseMappingChange) {
      return yield* training
        .updateExerciseMapping({ params: { id }, payload: mapping })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const setExerciseFavourite = Effect.fn("TrainingClient.setExerciseFavourite")(function* ({
      id,
      favourite,
    }: ExerciseFavouriteChange) {
      return yield* training
        .setExerciseFavourite({ params: { id }, payload: { favourite } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const listWatchAliases = training.listExerciseWatchAliases().pipe(
      Effect.map(({ aliases }) => aliases),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TrainingClient.listWatchAliases"),
    );

    const setWatchAlias = Effect.fn("TrainingClient.setWatchAlias")(function* (
      alias: NewExerciseWatchAlias,
    ) {
      return yield* training
        .setExerciseWatchAlias({ payload: alias })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const removeWatchAlias = Effect.fn("TrainingClient.removeWatchAlias")(function* (
      id: ExerciseWatchAliasId,
    ) {
      return yield* training
        .removeExerciseWatchAlias({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const listTemplates = training.listTemplates().pipe(
      Effect.map(({ templates }) => templates),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TrainingClient.listTemplates"),
    );

    const createTemplate = Effect.fn("TrainingClient.createTemplate")(function* (
      template: NewTemplate,
    ) {
      return yield* training
        .createTemplate({ payload: template })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const updateTemplate = Effect.fn("TrainingClient.updateTemplate")(function* ({
      id,
      ...template
    }: TemplateUpdate) {
      return yield* training
        .updateTemplate({ params: { id }, payload: template })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const removeTemplate = Effect.fn("TrainingClient.removeTemplate")(function* (id: TemplateId) {
      return yield* training
        .removeTemplate({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const listPlannedWorkouts = Effect.fn("TrainingClient.listPlannedWorkouts")(function* (
      from: Day,
      to: Day,
    ) {
      const { plannedWorkouts } = yield* training
        .listPlannedWorkouts({ query: { from, to } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return plannedWorkouts;
    });

    const createPlannedWorkout = Effect.fn("TrainingClient.createPlannedWorkout")(function* (
      workout: NewPlannedWorkout,
    ) {
      const { plannedWorkouts } = yield* training
        .createPlannedWorkout({ payload: workout })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return plannedWorkouts;
    });

    const updatePlannedWorkout = Effect.fn("TrainingClient.updatePlannedWorkout")(function* ({
      id,
      ...workout
    }: PlannedWorkoutChange) {
      const { plannedWorkouts } = yield* training
        .updatePlannedWorkout({ params: { id }, payload: workout })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return plannedWorkouts;
    });

    const reschedulePlannedWorkout = Effect.fn("TrainingClient.reschedulePlannedWorkout")(
      function* ({ id, ...move }: PlannedWorkoutMove) {
        const { plannedWorkouts } = yield* training
          .reschedulePlannedWorkout({ params: { id }, payload: move })
          .pipe(Effect.catchTags(transportFailures), reportingExpiry);

        return plannedWorkouts;
      },
    );

    const removePlannedWorkout = Effect.fn("TrainingClient.removePlannedWorkout")(function* ({
      id,
      ...scope
    }: PlannedWorkoutRemoval) {
      return yield* training
        .removePlannedWorkout({ params: { id }, query: scope })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const applyRecoveryAdjustment = Effect.fn("TrainingClient.applyRecoveryAdjustment")(function* (
      id: PlannedWorkoutId,
    ) {
      return yield* training
        .applyRecoveryAdjustment({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getPreviousPerformance = Effect.fn("TrainingClient.getPreviousPerformance")(function* (
      exerciseId: ExerciseId,
    ) {
      const { previousPerformance } = yield* training
        .getPreviousPerformance({ params: { exerciseId } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return Option.fromNullishOr(previousPerformance);
    });

    const getTemplatePreviousPerformance = Effect.fn(
      "TrainingClient.getTemplatePreviousPerformance",
    )(function* (id: TemplateId) {
      const { previousPerformances } = yield* training
        .getTemplatePreviousPerformance({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);

      return previousPerformances;
    });

    const logStrengthSession = Effect.fn("TrainingClient.logStrengthSession")(function* (
      session: NewStrengthSession,
    ) {
      return yield* training
        .logStrengthSession({ payload: session })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getStrengthSession = Effect.fn("TrainingClient.getStrengthSession")(function* (
      id: StrengthSessionId,
    ) {
      return yield* training
        .getStrengthSession({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const updateStrengthSession = Effect.fn("TrainingClient.updateStrengthSession")(function* ({
      id,
      ...details
    }: StrengthSessionChange) {
      return yield* training
        .updateStrengthSession({ params: { id }, payload: details })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const removeStrengthSession = Effect.fn("TrainingClient.removeStrengthSession")(function* (
      id: StrengthSessionId,
    ) {
      return yield* training
        .removeStrengthSession({ params: { id } })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const listWorkoutDrafts = training.listWorkoutDrafts().pipe(
      Effect.map(({ drafts }) => drafts),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TrainingClient.listWorkoutDrafts"),
    );

    const updateWorkoutDraft = Effect.fn("TrainingClient.updateWorkoutDraft")(function* ({
      id,
      ...update
    }: WorkoutDraftChange) {
      return yield* training
        .updateWorkoutDraft({ params: { id }, payload: update })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const confirmWorkoutDraft = Effect.fn("TrainingClient.confirmWorkoutDraft")(function* ({
      id,
      ...confirmation
    }: WorkoutDraftConfirmation) {
      return yield* training
        .confirmWorkoutDraft({ params: { id }, payload: confirmation })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getTrainingLoad = Effect.fn("TrainingClient.getTrainingLoad")(function* (
      day: Option.Option<Day>,
    ) {
      return yield* training
        .getTrainingLoad({
          query: Option.match(day, { onNone: () => ({}), onSome: (d) => ({ day: d }) }),
        })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getSyncSettings = training
      .getTrainingSyncSettings()
      .pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
        Effect.withSpan("TrainingClient.getSyncSettings"),
      );

    const updateSyncSettings = Effect.fn("TrainingClient.updateSyncSettings")(function* (
      preferences: TrainingSyncPreferences,
    ) {
      return yield* training
        .updateTrainingSyncSettings({ payload: preferences })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const syncTrainingFromWatch = Effect.fn("TrainingClient.syncTrainingFromWatch")(function* (
      pull: WatchPull,
    ) {
      return yield* training
        .syncTrainingFromWatch({ payload: pull })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const pushWorkoutsToWatch = Effect.fn("TrainingClient.pushWorkoutsToWatch")(function* (
      push: WatchPush,
    ) {
      return yield* training
        .pushWorkoutsToWatch({ payload: push })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    return TrainingClient.of({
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
      listPlannedWorkouts,
      createPlannedWorkout,
      updatePlannedWorkout,
      reschedulePlannedWorkout,
      removePlannedWorkout,
      applyRecoveryAdjustment,
      getPreviousPerformance,
      getTemplatePreviousPerformance,
      logStrengthSession,
      getStrengthSession,
      updateStrengthSession,
      removeStrengthSession,
      listWorkoutDrafts,
      updateWorkoutDraft,
      confirmWorkoutDraft,
      getTrainingLoad,
      getSyncSettings,
      updateSyncSettings,
      syncTrainingFromWatch,
      pushWorkoutsToWatch,
    });
  }),
);
