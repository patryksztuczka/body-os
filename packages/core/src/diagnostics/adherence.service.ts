import type { Experiment, ExperimentAdherence } from "@body-os/domain/diagnostics/experiment";
import type { UserId } from "@body-os/domain/identity/user";
import { Context, DateTime, Effect, Layer } from "effect";

import { FoodDaysService } from "../nutrition/index.ts";
import type { NutritionStorageError } from "../nutrition/index.ts";
import { TelemetryStore } from "../telemetry/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";
import { shiftDay } from "./day-math.ts";
import type { DiagnosticsStorageError } from "./diagnostics.errors.ts";
import { ExperimentStore } from "./experiment.store.ts";
import { adherenceOf } from "./food-adherence.ts";

export type AdherenceError =
  | DiagnosticsStorageError
  | NutritionStorageError
  | TelemetryStorageError;

export interface AdherenceServiceApi {
  readonly list: (
    userId: UserId,
    experiment: Experiment,
  ) => Effect.Effect<ReadonlyArray<ExperimentAdherence>, AdherenceError>;
}

export class AdherenceService extends Context.Service<AdherenceService, AdherenceServiceApi>()(
  "body-os/core/diagnostics/AdherenceService",
  {
    make: Effect.gen(function* () {
      const store = yield* ExperimentStore;
      const foodDays = yield* FoodDaysService;
      const telemetryStore = yield* TelemetryStore;

      const list = Effect.fn("AdherenceService.list")(function* (
        userId: UserId,
        experiment: Experiment,
      ) {
        const logged = yield* store.listAdherence(userId, experiment.id);

        if (experiment.foodIntervention === null) {
          return logged;
        }

        const days = yield* foodDays
          .list(userId, experiment.startDay, experiment.endDay)
          .pipe(Effect.catchTag("FoodDayRangeInvalidError", (error) => Effect.die(error)));

        const telemetry = yield* telemetryStore.listDailyTelemetry(userId, {
          from: shiftDay(experiment.startDay, 1),
          to: shiftDay(experiment.endDay, 1),
        });

        return adherenceOf({
          experiment,
          logged,
          foodDays: days,
          telemetry,
          computedAt: yield* DateTime.now,
        });
      });

      return { list };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
