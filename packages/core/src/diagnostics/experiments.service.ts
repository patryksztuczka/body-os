import {
  AdherenceDayOutsideExperimentError,
  ExperimentAlreadyEndedError,
  ExperimentNotFoundError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import type { ExperimentPeriodInvalidError } from "@body-os/domain/diagnostics/diagnostics.errors";
import type {
  Experiment,
  ExperimentAdherence,
  ExperimentEnding,
  ExperimentId,
  ExperimentReport,
  ExperimentStatus,
  NewAdherence,
  NewExperiment,
} from "@body-os/domain/diagnostics/experiment";
import type { UserId } from "@body-os/domain/identity/user";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import type { NutritionStorageError } from "../nutrition/index.ts";
import { TelemetryStore } from "../telemetry/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";
import { AdherenceService } from "./adherence.service.ts";
import { shiftDay, utcDayFromDateTime } from "./day-math.ts";
import type { DiagnosticsStorageError } from "./diagnostics.errors.ts";
import {
  computeExperimentReport,
  experimentBaselinePeriod,
  experimentEvaluatedTo,
  validateExperimentPeriod,
} from "./experiment-report.ts";
import { ExperimentStore } from "./experiment.store.ts";

export interface ExperimentsServiceApi {
  readonly start: (
    userId: UserId,
    experiment: NewExperiment,
  ) => Effect.Effect<Experiment, ExperimentPeriodInvalidError | DiagnosticsStorageError>;
  readonly list: (
    userId: UserId,
    status: Option.Option<ExperimentStatus>,
  ) => Effect.Effect<ReadonlyArray<Experiment>, DiagnosticsStorageError>;
  readonly logAdherence: (
    userId: UserId,
    experimentId: ExperimentId,
    adherence: NewAdherence,
  ) => Effect.Effect<
    ExperimentAdherence,
    ExperimentNotFoundError | AdherenceDayOutsideExperimentError | DiagnosticsStorageError
  >;
  readonly getReport: (
    userId: UserId,
    experimentId: ExperimentId,
  ) => Effect.Effect<
    ExperimentReport,
    | ExperimentNotFoundError
    | DiagnosticsStorageError
    | TelemetryStorageError
    | NutritionStorageError
  >;
  readonly end: (
    userId: UserId,
    experimentId: ExperimentId,
    status: ExperimentEnding,
  ) => Effect.Effect<
    Experiment,
    ExperimentNotFoundError | ExperimentAlreadyEndedError | DiagnosticsStorageError
  >;
}

export class ExperimentsService extends Context.Service<
  ExperimentsService,
  ExperimentsServiceApi
>()("body-os/core/diagnostics/ExperimentsService", {
  make: Effect.gen(function* () {
    const store = yield* ExperimentStore;
    const telemetryStore = yield* TelemetryStore;
    const adherenceService = yield* AdherenceService;

    const findOwned = (userId: UserId, experimentId: ExperimentId) =>
      store
        .find(userId, experimentId)
        .pipe(
          Effect.flatMap((found) =>
            Effect.fromOption(found).pipe(
              Effect.mapError(() => new ExperimentNotFoundError({ id: experimentId })),
            ),
          ),
        );

    const start = Effect.fn("ExperimentsService.start")(function* (
      userId: UserId,
      experiment: NewExperiment,
    ) {
      yield* Effect.fromResult(validateExperimentPeriod(experiment.startDay, experiment.endDay));
      const createdAt = yield* DateTime.now;

      return yield* store.insert({
        userId,
        intervention: experiment.intervention,
        hypothesis: experiment.hypothesis,
        startDay: experiment.startDay,
        endDay: experiment.endDay,
        targetSignals: [...new Set(experiment.targetSignals)],
        foodIntervention: experiment.foodIntervention ?? null,
        notes: experiment.notes ?? null,
        createdAt,
      });
    });

    const list = Effect.fn("ExperimentsService.list")(function* (
      userId: UserId,
      status: Option.Option<ExperimentStatus>,
    ) {
      return yield* store.list(userId, status);
    });

    const logAdherence = Effect.fn("ExperimentsService.logAdherence")(function* (
      userId: UserId,
      experimentId: ExperimentId,
      adherence: NewAdherence,
    ) {
      const experiment = yield* findOwned(userId, experimentId);

      if (adherence.day < experiment.startDay || adherence.day > experiment.endDay) {
        return yield* new AdherenceDayOutsideExperimentError({
          id: experiment.id,
          day: adherence.day,
          startDay: experiment.startDay,
          endDay: experiment.endDay,
        });
      }

      const loggedAt = yield* DateTime.now;

      return yield* store.saveAdherence({
        experimentId: experiment.id,
        day: adherence.day,
        adhered: adherence.adhered,
        note: adherence.note ?? null,
        loggedAt,
      });
    });

    const getReport = Effect.fn("ExperimentsService.getReport")(function* (
      userId: UserId,
      experimentId: ExperimentId,
    ) {
      const experiment = yield* findOwned(userId, experimentId);
      const today = utcDayFromDateTime(yield* DateTime.now);
      const baseline = experimentBaselinePeriod(experiment);
      const evaluatedTo = experimentEvaluatedTo(experiment, today) ?? baseline.to;

      const telemetry = yield* telemetryStore.listDailyTelemetry(userId, {
        from: baseline.from,
        to: shiftDay(evaluatedTo, 1),
      });

      const adherence = yield* adherenceService.list(userId, experiment);

      return computeExperimentReport({ experiment, telemetry, adherence, today });
    });

    const end = Effect.fn("ExperimentsService.end")(function* (
      userId: UserId,
      experimentId: ExperimentId,
      status: ExperimentEnding,
    ) {
      const experiment = yield* findOwned(userId, experimentId);

      if (experiment.status === status) {
        return experiment;
      }

      if (experiment.status !== "active") {
        return yield* new ExperimentAlreadyEndedError({
          id: experiment.id,
          status: experiment.status,
        });
      }

      const endedAt = yield* DateTime.now;
      const ended = yield* store.updateStatus(userId, experiment.id, status, endedAt);

      return yield* Effect.fromOption(ended).pipe(
        Effect.mapError(() => new ExperimentNotFoundError({ id: experiment.id })),
      );
    });

    return { start, list, logAdherence, getReport, end };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
