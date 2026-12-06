import { implement } from "@body-os/capability";
import {
  DiagnosticsService,
  EnergyBalanceService,
  ExperimentsService,
  FoodDayGuidanceService,
} from "@body-os/core/diagnostics";
import {
  DiagnosePeriod,
  EndExperiment,
  GetDailyCockpit,
  GetEnergyBalance,
  GetExperimentReport,
  GetFoodDayGuidance,
  GetTagCorrelations,
  ListExperiments,
  LogExperimentAdherence,
  StartExperiment,
} from "@body-os/domain/diagnostics/diagnostics.contracts";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { Effect, Option } from "effect";

export const DiagnosticsCapabilities = [
  implement(GetDailyCockpit, (requested) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const diagnostics = yield* DiagnosticsService;

      return yield* diagnostics.getDailyCockpit(user.id, requested);
    }).pipe(
      Effect.catchTags({
        DiagnosticsStorageError: (error) => Effect.die(error),
        TelemetryStorageError: (error) => Effect.die(error),
        CheckInStorageError: (error) => Effect.die(error),
        BodyStorageError: (error) => Effect.die(error),
        TrainingStorageError: (error) => Effect.die(error),
        NutritionStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(DiagnosePeriod, (period) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const diagnostics = yield* DiagnosticsService;

      return yield* diagnostics.diagnosePeriod(user.id, period);
    }).pipe(
      Effect.catchTags({
        DiagnosticsStorageError: (error) => Effect.die(error),
        TelemetryStorageError: (error) => Effect.die(error),
        CheckInStorageError: (error) => Effect.die(error),
        BodyStorageError: (error) => Effect.die(error),
        TrainingStorageError: (error) => Effect.die(error),
        NutritionStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(GetTagCorrelations, (period) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const diagnostics = yield* DiagnosticsService;

      return yield* diagnostics.getTagCorrelations(user.id, period);
    }).pipe(
      Effect.catchTags({
        TelemetryStorageError: (error) => Effect.die(error),
        CheckInStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(GetEnergyBalance, (requested) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const energyBalance = yield* EnergyBalanceService;

      return yield* energyBalance.get(user.id, requested);
    }).pipe(
      Effect.catchTags({
        NutritionStorageError: (error) => Effect.die(error),
        BodyStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(GetFoodDayGuidance, (requested) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const guidance = yield* FoodDayGuidanceService;

      return yield* guidance.get(user.id, requested);
    }).pipe(
      Effect.catchTags({
        NutritionStorageError: (error) => Effect.die(error),
        CatalogStorageError: (error) => Effect.die(error),
        TelemetryStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(StartExperiment, (experiment) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const experiments = yield* ExperimentsService;

      return yield* experiments.start(user.id, experiment);
    }).pipe(Effect.catchTag("DiagnosticsStorageError", (error) => Effect.die(error))),
  ),
  implement(ListExperiments, ({ status }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const experiments = yield* ExperimentsService;

      return { experiments: yield* experiments.list(user.id, Option.fromUndefinedOr(status)) };
    }).pipe(Effect.catchTag("DiagnosticsStorageError", (error) => Effect.die(error))),
  ),
  implement(LogExperimentAdherence, ({ experimentId, ...adherence }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const experiments = yield* ExperimentsService;

      return yield* experiments.logAdherence(user.id, experimentId, adherence);
    }).pipe(Effect.catchTag("DiagnosticsStorageError", (error) => Effect.die(error))),
  ),
  implement(GetExperimentReport, ({ experimentId }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const experiments = yield* ExperimentsService;

      return yield* experiments.getReport(user.id, experimentId);
    }).pipe(
      Effect.catchTags({
        DiagnosticsStorageError: (error) => Effect.die(error),
        TelemetryStorageError: (error) => Effect.die(error),
        NutritionStorageError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(EndExperiment, ({ experimentId, status }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const experiments = yield* ExperimentsService;

      return yield* experiments.end(user.id, experimentId, status);
    }).pipe(Effect.catchTag("DiagnosticsStorageError", (error) => Effect.die(error))),
  ),
] as const;
