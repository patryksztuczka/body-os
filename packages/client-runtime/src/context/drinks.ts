import { Api } from "@body-os/domain/api";
import type {
  Drink,
  DrinkDay,
  DrinkId,
  GlassMl,
  NewDrink,
  WaterGlasses,
  WaterGoal,
} from "@body-os/domain/context/drink";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, Effect, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { DrinksUnavailableError } from "./drinks.errors.ts";

export type DrinksError = DrinksUnavailableError | UnauthorizedError;

export type WaterGoalChange = { readonly glasses: WaterGlasses; readonly glassMl: GlassMl };

export interface DrinksApi {
  readonly getDay: (day: Day) => Effect.Effect<DrinkDay, DrinksError>;
  readonly log: (drink: NewDrink) => Effect.Effect<Drink, DrinksError>;
  readonly delete: (id: DrinkId) => Effect.Effect<void, DrinksError>;
  readonly setWaterGoal: (goal: WaterGoalChange) => Effect.Effect<WaterGoal, DrinksError>;
}

export class Drinks extends Context.Service<Drinks, DrinksApi>()(
  "body-os/client-runtime/context/Drinks",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new DrinksUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const DrinksHttpLayer = Layer.effect(
  Drinks,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });
    const context = client.context;

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const getDay = Effect.fn("Drinks.getDay")(function* (day: Day) {
      return yield* context["body_os.get_drink_day"]({ params: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const log = Effect.fn("Drinks.log")(function* ({ id, ...drink }: NewDrink) {
      return yield* context["body_os.log_drink"]({ params: { id }, payload: drink }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const remove = Effect.fn("Drinks.delete")(function* (id: DrinkId) {
      return yield* context["body_os.delete_drink"]({ params: { id } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const setWaterGoal = Effect.fn("Drinks.setWaterGoal")(function* (goal: WaterGoalChange) {
      return yield* context["body_os.set_water_goal"]({ payload: goal }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    return Drinks.of({ getDay, log, delete: remove, setWaterGoal });
  }),
);
