import { Day as BodyDay } from "@body-os/domain/body/day";
import { ENERGY_BALANCE_WINDOW_DAYS } from "@body-os/domain/diagnostics/energy-balance";
import type { EnergyBalance } from "@body-os/domain/diagnostics/energy-balance";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { BodyService } from "../body/index.ts";
import type { BodyStorageError } from "../body/index.ts";
import { FoodDaysService } from "../nutrition/index.ts";
import type { NutritionStorageError } from "../nutrition/index.ts";
import { shiftDay, utcDayFromDateTime } from "./day-math.ts";
import { assembleEnergyBalance, energyBalanceWindow } from "./energy-balance.ts";

export interface EnergyBalanceRequest {
  readonly day?: Day | undefined;
}

export interface EnergyBalanceServiceApi {
  readonly get: (
    userId: UserId,
    requested: EnergyBalanceRequest,
  ) => Effect.Effect<EnergyBalance, NutritionStorageError | BodyStorageError>;
}

export class EnergyBalanceService extends Context.Service<
  EnergyBalanceService,
  EnergyBalanceServiceApi
>()("body-os/core/diagnostics/EnergyBalanceService", {
  make: Effect.gen(function* () {
    const foodDays = yield* FoodDaysService;
    const body = yield* BodyService;

    const get = Effect.fn("EnergyBalanceService.get")(function* (
      userId: UserId,
      requested: EnergyBalanceRequest,
    ) {
      const to = requested.day ?? utcDayFromDateTime(yield* DateTime.now);
      const window = energyBalanceWindow(to);

      const days = yield* foodDays
        .list(userId, window.from, window.to)
        .pipe(Effect.catchTag("FoodDayRangeInvalidError", (error) => Effect.die(error)));

      const bodyAndLabs = yield* body.getBodyAndLabs(
        userId,
        Option.some(BodyDay.make(shiftDay(window.from, -ENERGY_BALANCE_WINDOW_DAYS))),
      );

      return assembleEnergyBalance({
        to,
        foodDays: days,
        weightTrend: bodyAndLabs.weight.weightTrend,
      });
    });

    return { get };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
