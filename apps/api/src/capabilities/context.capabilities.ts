import { implement } from "@body-os/capability";
import { CheckInsService, DrinksService } from "@body-os/core/context";
import {
  DeleteDrink,
  GetCheckIn,
  GetDrinkDay,
  ListCheckIns,
  ListTags,
  LogDailyContext,
  LogDrink,
  SetWaterGoal,
} from "@body-os/domain/context/context.contracts";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { Effect } from "effect";

export const ContextCapabilities = [
  implement(LogDailyContext, ({ day, ...checkIn }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const checkIns = yield* CheckInsService;

      return yield* checkIns.log(user.id, day, checkIn);
    }).pipe(Effect.catchTag("CheckInStorageError", (error) => Effect.die(error))),
  ),
  implement(GetCheckIn, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const checkIns = yield* CheckInsService;

      return yield* checkIns.get(user.id, day);
    }).pipe(Effect.catchTag("CheckInStorageError", (error) => Effect.die(error))),
  ),
  implement(ListCheckIns, ({ from, to }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const checkIns = yield* CheckInsService;

      return { checkIns: yield* checkIns.list(user.id, from, to) };
    }).pipe(Effect.catchTag("CheckInStorageError", (error) => Effect.die(error))),
  ),
  implement(ListTags, () =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const checkIns = yield* CheckInsService;

      return { tags: yield* checkIns.listTags(user.id) };
    }).pipe(Effect.catchTag("CheckInStorageError", (error) => Effect.die(error))),
  ),
  implement(LogDrink, (drink) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const drinks = yield* DrinksService;

      return yield* drinks.log(user.id, drink);
    }).pipe(Effect.catchTag("DrinkStorageError", (error) => Effect.die(error))),
  ),
  implement(DeleteDrink, ({ id }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const drinks = yield* DrinksService;

      return yield* drinks.delete(user.id, id);
    }).pipe(Effect.catchTag("DrinkStorageError", (error) => Effect.die(error))),
  ),
  implement(GetDrinkDay, ({ day }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const drinks = yield* DrinksService;

      return yield* drinks.getDay(user.id, day);
    }).pipe(Effect.catchTag("DrinkStorageError", (error) => Effect.die(error))),
  ),
  implement(SetWaterGoal, (goal) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const drinks = yield* DrinksService;

      return yield* drinks.setWaterGoal(user.id, goal);
    }).pipe(Effect.catchTag("DrinkStorageError", (error) => Effect.die(error))),
  ),
] as const;
