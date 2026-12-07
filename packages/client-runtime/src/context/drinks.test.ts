import { DrinkId, GlassMl, WaterGlasses } from "@body-os/domain/context/drink";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Predicate, Ref } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { Drinks, DrinksHttpLayer } from "./drinks.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });

const apiAnswering = (seen: Ref.Ref<ReadonlyArray<Seen>>, response: () => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(seen, (requests) => [
        ...requests,
        {
          method: request.method,
          url: url.href,
          body: Predicate.isTagged(request.body, "Uint8Array")
            ? new TextDecoder().decode(request.body.body)
            : "",
        },
      ]).pipe(Effect.as(HttpClientResponse.fromWeb(request, response()))),
    ),
  );

const apiUnreachable = Layer.succeed(
  HttpClient.HttpClient,
  HttpClient.make((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ request, description: "connection refused" }),
      }),
    ),
  ),
);

const countingExpiries = (expiries: Ref.Ref<number>) =>
  Layer.succeed(SessionExpiry, { expire: Ref.update(expiries, (count) => count + 1) });

const drinks = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) => DrinksHttpLayer.pipe(Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]));

const coffeeId = DrinkId.make("6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e0f");

const coffee = {
  id: coffeeId,
  kind: "coffee",
  day: "2026-12-07",
  drunkAt: "2026-12-07T14:52:00.000+01:00",
};

const drinkDay = {
  day: "2026-12-07",
  drinks: [coffee],
  waterGoal: { glasses: 8, glassMl: 250 },
};

describe("DrinksHttpLayer", () => {
  it.effect("reads the Drinks and the Water Goal of a Day", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* Drinks.use((client) => client.getDay(Day.make("2026-12-07"))).pipe(
        Effect.provide(drinks(apiAnswering(seen, () => json(200, JSON.stringify(drinkDay))))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/context/drink-days/2026-12-07"]],
      );
      assert.deepStrictEqual(
        found.drinks.map((drink) => drink.kind),
        ["coffee"],
      );
      assert.strictEqual(found.waterGoal.glasses, 8);
    }),
  );

  it.effect("logs a Drink with PUT under the id the phone picked and the User's offset", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const drunkAt = DateTime.makeZonedUnsafe("2026-12-07T13:52:00.000Z", {
        timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
      });

      const saved = yield* Drinks.use((client) =>
        client.log({ id: coffeeId, kind: "coffee", drunkAt }),
      ).pipe(Effect.provide(drinks(apiAnswering(seen, () => json(200, JSON.stringify(coffee))))));

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, `http://api.test/api/context/drinks/${coffeeId}`);
      assert.deepStrictEqual(JSON.parse(request?.body ?? ""), {
        kind: "coffee",
        drunkAt: "2026-12-07T14:52:00.000+01:00",
      });
      assert.strictEqual(saved.id, coffeeId);
    }),
  );

  it.effect("deletes a Drink by its id", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* Drinks.use((client) => client.delete(coffeeId)).pipe(
        Effect.provide(drinks(apiAnswering(seen, () => new Response(null, { status: 204 })))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["DELETE", `http://api.test/api/context/drinks/${coffeeId}`]],
      );
    }),
  );

  it.effect("sets the Water Goal", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const goal = yield* Drinks.use((client) =>
        client.setWaterGoal({ glasses: WaterGlasses.make(10), glassMl: GlassMl.make(330) }),
      ).pipe(
        Effect.provide(drinks(apiAnswering(seen, () => json(200, '{"glasses":10,"glassMl":330}')))),
      );

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, "http://api.test/api/context/water-goal");
      assert.deepStrictEqual(JSON.parse(request?.body ?? ""), { glasses: 10, glassMl: 330 });
      assert.strictEqual(goal.glassMl, 330);
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* Drinks.use((client) => client.getDay(Day.make("2026-12-07"))).pipe(
        Effect.flip,
        Effect.provide(
          drinks(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with DrinksUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* Drinks.use((client) => client.log({ id: coffeeId, kind: "water" })).pipe(
        Effect.flip,
        Effect.provide(drinks(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "DrinksUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});
