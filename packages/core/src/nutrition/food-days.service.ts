import type { UserId } from "@body-os/domain/identity/user";
import { FOOD_DAYS_RANGE_MAX_DAYS, foodDayOf, summaryOf } from "@body-os/domain/nutrition/food-day";
import type { DayClosure, FoodDay, FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { goalInForce } from "@body-os/domain/nutrition/nutrition-goal";
import {
  FoodDayEmptyError,
  FoodDayRangeInvalidError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer } from "effect";

import { countDays, enumerateDays } from "../telemetry/index.ts";
import { DayClosureStore } from "./day-closure.store.ts";
import { FoodEntryStore } from "./food-entry.store.ts";
import { NutritionGoalsService } from "./nutrition-goals.service.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";

export interface FoodDaysServiceApi {
  readonly get: (userId: UserId, day: Day) => Effect.Effect<FoodDay, NutritionStorageError>;
  readonly list: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<
    ReadonlyArray<FoodDaySummary>,
    FoodDayRangeInvalidError | NutritionStorageError
  >;
  readonly close: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<DayClosure, FoodDayEmptyError | NutritionStorageError>;
  readonly reopen: (userId: UserId, day: Day) => Effect.Effect<void, NutritionStorageError>;
}

export class FoodDaysService extends Context.Service<FoodDaysService, FoodDaysServiceApi>()(
  "body-os/core/nutrition/FoodDaysService",
  {
    make: Effect.gen(function* () {
      const entries = yield* FoodEntryStore;
      const closures = yield* DayClosureStore;
      const goals = yield* NutritionGoalsService;

      const loadBetween = Effect.fn("FoodDaysService.loadBetween")(function* (
        userId: UserId,
        from: Day,
        to: Day,
      ) {
        const { logged, closed, set } = yield* Effect.all({
          logged: entries.listBetween(userId, from, to),
          closed: closures.listBetween(userId, from, to),
          set: goals.listUpTo(userId, to),
        });

        return (day: Day) =>
          foodDayOf({
            day,
            entries: logged.filter((entry) => entry.day === day),
            goal: goalInForce(set, day),
            closedAt: closed.find((closure) => closure.day === day)?.closedAt ?? null,
          });
      });

      const get = Effect.fn("FoodDaysService.get")(function* (userId: UserId, day: Day) {
        const foodDayOn = yield* loadBetween(userId, day, day);

        return foodDayOn(day);
      });

      const list = Effect.fn("FoodDaysService.list")(function* (
        userId: UserId,
        from: Day,
        to: Day,
      ) {
        if (from > to || countDays({ from, to }) > FOOD_DAYS_RANGE_MAX_DAYS) {
          return yield* new FoodDayRangeInvalidError({
            from,
            to,
            maximumDays: FOOD_DAYS_RANGE_MAX_DAYS,
          });
        }

        const foodDayOn = yield* loadBetween(userId, from, to);

        return enumerateDays({ from, to }).map((day) => summaryOf(foodDayOn(day)));
      });

      const close = Effect.fn("FoodDaysService.close")(function* (userId: UserId, day: Day) {
        const logged = yield* entries.listBetween(userId, day, day);

        if (logged.length === 0) {
          return yield* new FoodDayEmptyError({ day });
        }

        return yield* closures.close(userId, day, yield* DateTime.now);
      });

      const reopen = Effect.fn("FoodDaysService.reopen")(function* (userId: UserId, day: Day) {
        yield* closures.reopen(userId, day);
      });

      return { get, list, close, reopen };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
