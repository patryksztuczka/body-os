import { DEFAULT_WATER_GOAL, dayOfDrunkAt, Drink, DrinkDay } from "@body-os/domain/context/drink";
import type { DrinkId, NewDrink, WaterGoal } from "@body-os/domain/context/drink";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import type { DrinkStorageError } from "./drink.errors.ts";
import { DrinkStore } from "./drink.store.ts";
import type { WaterGoalRecord } from "./drink.store.ts";

export interface DrinksServiceApi {
  readonly log: (userId: UserId, drink: NewDrink) => Effect.Effect<Drink, DrinkStorageError>;
  readonly delete: (userId: UserId, id: DrinkId) => Effect.Effect<void, DrinkStorageError>;
  readonly getDay: (userId: UserId, day: Day) => Effect.Effect<DrinkDay, DrinkStorageError>;
  readonly setWaterGoal: (
    userId: UserId,
    goal: WaterGoalRecord,
  ) => Effect.Effect<WaterGoal, DrinkStorageError>;
}

export class DrinksService extends Context.Service<DrinksService, DrinksServiceApi>()(
  "body-os/core/context/DrinksService",
  {
    make: Effect.gen(function* () {
      const store = yield* DrinkStore;

      const log = Effect.fn("DrinksService.log")(function* (userId: UserId, drink: NewDrink) {
        const loggedAt = yield* DateTime.now;
        const drunkAt = drink.drunkAt ?? DateTime.setZoneOffset(loggedAt, 0);

        return yield* store.insert(
          userId,
          new Drink({ id: drink.id, kind: drink.kind, day: dayOfDrunkAt(drunkAt), drunkAt }),
          loggedAt,
        );
      });

      const remove = Effect.fn("DrinksService.remove")(function* (userId: UserId, id: DrinkId) {
        yield* store.remove(userId, id);
      });

      const getDay = Effect.fn("DrinksService.getDay")(function* (userId: UserId, day: Day) {
        const drinks = yield* store.listOfDay(userId, day);
        const waterGoal = yield* store.findWaterGoal(userId);

        return new DrinkDay({
          day,
          drinks,
          waterGoal: Option.getOrElse(waterGoal, () => DEFAULT_WATER_GOAL),
        });
      });

      const setWaterGoal = Effect.fn("DrinksService.setWaterGoal")(function* (
        userId: UserId,
        goal: WaterGoalRecord,
      ) {
        return yield* store.saveWaterGoal(userId, goal, yield* DateTime.now);
      });

      return { log, delete: remove, getDay, setWaterGoal };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
