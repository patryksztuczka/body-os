import { Api } from "@body-os/domain/api";
import type { DailyCockpit } from "@body-os/domain/diagnostics/daily-cockpit";
import type {
  AdherenceDayOutsideExperimentError,
  DiagnosticsPeriodInvalidError,
  DiagnosticsPeriodTooLongError,
  ExperimentAlreadyEndedError,
  ExperimentNotFoundError,
  ExperimentPeriodInvalidError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import type {
  Experiment,
  ExperimentAdherence,
  ExperimentEnding,
  ExperimentId,
  ExperimentReport,
  NewAdherence,
  NewExperiment,
} from "@body-os/domain/diagnostics/experiment";
import type { FoodDayGuidance } from "@body-os/domain/diagnostics/food-day-guidance";
import type { TagCorrelationReport } from "@body-os/domain/diagnostics/tag-correlation";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, Effect, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { DiagnosticsUnavailableError } from "./diagnostics-client.errors.ts";

export type DiagnosticsClientError = DiagnosticsUnavailableError | UnauthorizedError;

export type AdherenceInput = NewAdherence & { readonly experimentId: ExperimentId };

export type ExperimentEndingInput = {
  readonly experimentId: ExperimentId;
  readonly status: ExperimentEnding;
};

export interface DiagnosticsClientApi {
  readonly getDailyCockpit: (day: Day) => Effect.Effect<DailyCockpit, DiagnosticsClientError>;
  readonly getEnergyBalance: (day: Day) => Effect.Effect<EnergyBalance, DiagnosticsClientError>;
  readonly getFoodDayGuidance: (day: Day) => Effect.Effect<FoodDayGuidance, DiagnosticsClientError>;
  readonly getTagCorrelations: Effect.Effect<
    TagCorrelationReport,
    DiagnosticsPeriodInvalidError | DiagnosticsPeriodTooLongError | DiagnosticsClientError
  >;
  readonly listExperiments: Effect.Effect<ReadonlyArray<Experiment>, DiagnosticsClientError>;
  readonly startExperiment: (
    experiment: NewExperiment,
  ) => Effect.Effect<Experiment, ExperimentPeriodInvalidError | DiagnosticsClientError>;
  readonly logExperimentAdherence: (
    adherence: AdherenceInput,
  ) => Effect.Effect<
    ExperimentAdherence,
    ExperimentNotFoundError | AdherenceDayOutsideExperimentError | DiagnosticsClientError
  >;
  readonly endExperiment: (
    ending: ExperimentEndingInput,
  ) => Effect.Effect<
    Experiment,
    ExperimentNotFoundError | ExperimentAlreadyEndedError | DiagnosticsClientError
  >;
  readonly getExperimentReport: (
    experimentId: ExperimentId,
  ) => Effect.Effect<ExperimentReport, ExperimentNotFoundError | DiagnosticsClientError>;
}

export class DiagnosticsClient extends Context.Service<DiagnosticsClient, DiagnosticsClientApi>()(
  "body-os/client-runtime/diagnostics/DiagnosticsClient",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new DiagnosticsUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const DiagnosticsHttpClientLayer = Layer.effect(
  DiagnosticsClient,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });
    const diagnostics = client.diagnostics;

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const getDailyCockpit = Effect.fn("DiagnosticsClient.getDailyCockpit")(function* (day: Day) {
      return yield* diagnostics["body_os.get_daily_cockpit"]({ query: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const getEnergyBalance = Effect.fn("DiagnosticsClient.getEnergyBalance")(function* (day: Day) {
      return yield* diagnostics["body_os.get_energy_balance"]({ query: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const getFoodDayGuidance = Effect.fn("DiagnosticsClient.getFoodDayGuidance")(function* (
      day: Day,
    ) {
      return yield* diagnostics["body_os.get_food_day_guidance"]({ query: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const getTagCorrelations = diagnostics["body_os.get_tag_correlations"]({ query: {} }).pipe(
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("DiagnosticsClient.getTagCorrelations"),
    );

    const listExperiments = diagnostics["body_os.list_experiments"]({ query: {} }).pipe(
      Effect.map(({ experiments }) => experiments),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("DiagnosticsClient.listExperiments"),
    );

    const startExperiment = Effect.fn("DiagnosticsClient.startExperiment")(function* (
      experiment: NewExperiment,
    ) {
      return yield* diagnostics["body_os.start_experiment"]({ payload: experiment }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const logExperimentAdherence = Effect.fn("DiagnosticsClient.logExperimentAdherence")(
      function* ({ experimentId, day, ...adherence }: AdherenceInput) {
        return yield* diagnostics["body_os.log_experiment_adherence"]({
          params: { experimentId, day },
          payload: adherence,
        }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
      },
    );

    const endExperiment = Effect.fn("DiagnosticsClient.endExperiment")(function* ({
      experimentId,
      status,
    }: ExperimentEndingInput) {
      return yield* diagnostics["body_os.end_experiment"]({
        params: { experimentId },
        payload: { status },
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const getExperimentReport = Effect.fn("DiagnosticsClient.getExperimentReport")(function* (
      experimentId: ExperimentId,
    ) {
      return yield* diagnostics["body_os.get_experiment_report"]({
        params: { experimentId },
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    return DiagnosticsClient.of({
      getDailyCockpit,
      getEnergyBalance,
      getFoodDayGuidance,
      getTagCorrelations,
      listExperiments,
      startExperiment,
      logExperimentAdherence,
      endExperiment,
      getExperimentReport,
    });
  }),
);
