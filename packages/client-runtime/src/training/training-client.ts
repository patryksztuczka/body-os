import { Api } from "@body-os/domain/api";
import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise, ExerciseId, NewExercise } from "@body-os/domain/training/exercise";
import type {
  NewStrengthSession,
  StrengthSession,
} from "@body-os/domain/training/strength-session";
import type { NewTemplate, Template, TemplateId } from "@body-os/domain/training/template";
import type { PreviousPerformance, TrainingLoad } from "@body-os/domain/training/training-load";
import type {
  ExerciseNameTakenError,
  ExerciseNotFoundError,
  PlannedWorkoutNotFoundError,
  TemplateNotFoundError,
} from "@body-os/domain/training/training.errors";
import { Context, Effect, Layer, Option } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TrainingUnavailableError } from "./training-client.errors.ts";

export type TrainingClientError = TrainingUnavailableError | UnauthorizedError;

export type TemplateUpdate = { readonly id: TemplateId } & NewTemplate;

export interface TrainingClientApi {
  readonly listExercises: Effect.Effect<ReadonlyArray<Exercise>, TrainingClientError>;
  readonly createExercise: (
    exercise: NewExercise,
  ) => Effect.Effect<Exercise, ExerciseNameTakenError | TrainingClientError>;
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
  readonly getTrainingLoad: (
    day: Option.Option<Day>,
  ) => Effect.Effect<TrainingLoad, TrainingClientError>;
  readonly getDailyCockpit: Effect.Effect<DailyCockpit, TrainingClientError>;
}

export class TrainingClient extends Context.Service<TrainingClient, TrainingClientApi>()(
  "body-os/client-runtime/training/TrainingClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new TrainingUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const TrainingHttpClientLayer = Layer.effect(
  TrainingClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });
    const training = client.training;

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const listExercises = training.listExercises({ query: {} }).pipe(
      Effect.map(({ exercises }) => exercises),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TrainingClient.listExercises"),
    );

    const createExercise = Effect.fn("TrainingClient.createExercise")(function* (
      exercise: NewExercise,
    ) {
      return yield* training
        .createExercise({ payload: exercise })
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

    const getTrainingLoad = Effect.fn("TrainingClient.getTrainingLoad")(function* (
      day: Option.Option<Day>,
    ) {
      return yield* training
        .getTrainingLoad({
          query: Option.match(day, { onNone: () => ({}), onSome: (d) => ({ day: d }) }),
        })
        .pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getDailyCockpit = client.diagnostics["body_os.get_daily_cockpit"]({ query: {} }).pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("TrainingClient.getDailyCockpit"),
    );

    return TrainingClient.of({
      listExercises,
      createExercise,
      listTemplates,
      createTemplate,
      updateTemplate,
      removeTemplate,
      getPreviousPerformance,
      getTemplatePreviousPerformance,
      logStrengthSession,
      getTrainingLoad,
      getDailyCockpit,
    });
  }),
);
