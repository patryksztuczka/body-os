import { DrinkId } from "@body-os/domain/context/drink";
import type { Drink, NewDrink } from "@body-os/domain/context/drink";
import type { Day } from "@body-os/domain/telemetry/day";
import { Duration, Effect, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { clientRuntime, randomUuid } from "../atom-runtime/index.ts";
import { Drinks } from "./drinks.ts";
import type { WaterGoalChange } from "./drinks.ts";

export const drinkReactivity = ["drinks"] as const;

const NOTICE_SECONDS = 5;

export type DrinkToLog = Omit<NewDrink, "id">;

export const drinkDay = Atom.family((day: Day) =>
  clientRuntime
    .atom(Drinks.use((client) => client.getDay(day)))
    .pipe(Atom.withReactivity(drinkReactivity)),
);

const newDrinkId = Effect.map(randomUuid, (uuid) => DrinkId.make(uuid));

export const logDrink = clientRuntime.fn(
  Effect.fnUntraced(function* (drink: DrinkToLog) {
    const id = yield* newDrinkId;

    return yield* Drinks.use((client) => client.log({ ...drink, id }));
  }),
  { concurrent: true, reactivityKeys: drinkReactivity },
);

export const deleteDrink = clientRuntime.fn(
  (id: DrinkId) => Drinks.use((client) => client.delete(id)),
  { concurrent: true, reactivityKeys: drinkReactivity },
);

export const setWaterGoal = clientRuntime.fn(
  (goal: WaterGoalChange) => Drinks.use((client) => client.setWaterGoal(goal)),
  { reactivityKeys: drinkReactivity },
);

export const loggedDrinkNotice = Atom.make<Option.Option<Drink>>(Option.none()).pipe(
  Atom.keepAlive,
);

export const showLoggedDrink = clientRuntime
  .fn(
    Effect.fnUntraced(function* (drink: Drink) {
      const registry = yield* AtomRegistry.AtomRegistry;

      registry.set(loggedDrinkNotice, Option.some(drink));

      yield* Effect.sleep(Duration.seconds(NOTICE_SECONDS));

      registry.update(loggedDrinkNotice, (shown) =>
        Option.exists(shown, (current) => current.id === drink.id) ? Option.none() : shown,
      );
    }),
  )
  .pipe(Atom.keepAlive);
