import { BASELINE_WINDOW_DAYS } from "@body-os/domain/diagnostics/diagnostics";
import type { FoodDayGuidance } from "@body-os/domain/diagnostics/food-day-guidance";
import type { UserId } from "@body-os/domain/identity/user";
import { RECENT_FOODS_LIMIT_MAX } from "@body-os/domain/nutrition/recent-food";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer } from "effect";

import { FoodDaysService, ProductsService } from "../nutrition/index.ts";
import type { NutritionStorageError, ProductsStorageError } from "../nutrition/index.ts";
import { TelemetryStore } from "../telemetry/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";
import { shiftDay, utcDayFromDateTime } from "./day-math.ts";
import { foodDayGuidance } from "./food-day-guidance.ts";

export interface FoodDayGuidanceRequest {
  readonly day?: Day | undefined;
}

export interface FoodDayGuidanceServiceApi {
  readonly get: (
    userId: UserId,
    requested: FoodDayGuidanceRequest,
  ) => Effect.Effect<
    FoodDayGuidance,
    NutritionStorageError | ProductsStorageError | TelemetryStorageError
  >;
}

export class FoodDayGuidanceService extends Context.Service<
  FoodDayGuidanceService,
  FoodDayGuidanceServiceApi
>()("body-os/core/diagnostics/FoodDayGuidanceService", {
  make: Effect.gen(function* () {
    const foodDays = yield* FoodDaysService;
    const products = yield* ProductsService;
    const telemetry = yield* TelemetryStore;

    const get = Effect.fn("FoodDayGuidanceService.get")(function* (
      userId: UserId,
      requested: FoodDayGuidanceRequest,
    ) {
      const day = requested.day ?? utcDayFromDateTime(yield* DateTime.now);

      const foodDay = yield* foodDays.get(userId, day);
      const recentFoods = yield* products.listRecent(userId, RECENT_FOODS_LIMIT_MAX);

      const telemetryHistory = yield* telemetry.listDailyTelemetry(userId, {
        from: shiftDay(day, 1 - BASELINE_WINDOW_DAYS),
        to: day,
      });

      return foodDayGuidance({ foodDay, recentFoods, telemetryHistory });
    });

    return { get };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
