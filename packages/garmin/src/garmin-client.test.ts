import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Fiber, Layer, Schema } from "effect";
import { TestClock } from "effect/testing";

import { GarminClient } from "./garmin-client.ts";
import {
  alice,
  emptyReply,
  jsonReply,
  makeGarminConnect,
  testOptions,
} from "./testing/garmin-connect.ts";

const Reply = Schema.Struct({ value: Schema.Finite });

const get = { operation: "read", method: "GET", path: "/thing" } as const;

const post = { operation: "create", method: "POST", path: "/thing", body: { a: 1 } } as const;

const put = { operation: "replace", method: "PUT", path: "/thing", body: { a: 1 } } as const;

const remove = { operation: "remove", method: "DELETE", path: "/thing" } as const;

const openSession = (
  garmin: Effect.Success<ReturnType<typeof makeGarminConnect>>,
  onForbidden: "expireConnection" | "reject" = "reject",
) =>
  Effect.gen(function* () {
    const client = yield* GarminClient;

    return yield* client.openSession(alice, onForbidden);
  }).pipe(Effect.provide(GarminClient.layer(testOptions).pipe(Layer.provide(garmin.layer))));

describe("GarminClient", () => {
  for (const request of [get, put, remove]) {
    it.effect(`repeats a ${request.method} that failed for a moment`, () =>
      Effect.gen(function* () {
        const garmin = yield* makeGarminConnect((_call, earlierCalls) =>
          earlierCalls < 2 ? emptyReply(503) : jsonReply({ value: 1 }),
        );

        const session = yield* openSession(garmin);
        const sending = yield* Effect.forkChild(session.send(request));

        yield* TestClock.adjust("2 seconds");
        yield* Fiber.join(sending);

        assert.strictEqual(garmin.calls.length, 3);
      }),
    );
  }

  for (const status of [429, 500, 503]) {
    it.effect(`never repeats a POST answered with ${status}`, () =>
      Effect.gen(function* () {
        const garmin = yield* makeGarminConnect(() => emptyReply(status));
        const session = yield* openSession(garmin);
        const sending = yield* Effect.forkChild(Effect.flip(session.readJson(post, Reply)));

        yield* TestClock.adjust("1 minute");

        const error = yield* Fiber.join(sending);

        assert.strictEqual(
          error._tag,
          status === 429
            ? "TelemetryProviderRateLimitedError"
            : "TelemetryProviderUnavailableError",
        );
        assert.strictEqual(garmin.calls.length, 1);
      }),
    );
  }

  it.effect("waits for Retry-After before it repeats", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect((_call, earlierCalls) =>
        earlierCalls === 0
          ? new Response(null, { status: 429, headers: { "Retry-After": "3" } })
          : jsonReply({ value: 7 }),
      );

      const session = yield* openSession(garmin);
      const reading = yield* Effect.forkChild(session.readJson(get, Reply));

      yield* TestClock.adjust("2900 millis");
      assert.strictEqual(garmin.calls.length, 1);

      yield* TestClock.adjust("200 millis");
      assert.deepStrictEqual(yield* Fiber.join(reading), { value: 7 });
    }),
  );

  it.effect("waits at most five seconds for a long Retry-After", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect((_call, earlierCalls) =>
        earlierCalls === 0
          ? new Response(null, { status: 429, headers: { "Retry-After": "3600" } })
          : jsonReply({ value: 7 }),
      );

      const session = yield* openSession(garmin);
      const reading = yield* Effect.forkChild(session.readJson(get, Reply));

      yield* TestClock.adjust("5 seconds");

      assert.deepStrictEqual(yield* Fiber.join(reading), { value: 7 });
    }),
  );

  it.effect("counts deleting something that is already gone as done", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(404));
      const session = yield* openSession(garmin);

      yield* session.send(remove);

      assert.strictEqual(garmin.calls.length, 1);
    }),
  );

  it.effect("reads a missing resource as null and rejects a write to it", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(404));
      const session = yield* openSession(garmin);

      assert.isNull(yield* session.readJson(get, Reply));

      const error = yield* Effect.flip(session.send(put));

      assert.strictEqual(error._tag, "GarminRequestRejectedError");
    }),
  );

  it.effect("repeats a POST once after a 401, with the refreshed token", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(({ token }) =>
        token === "token-0" ? emptyReply(401) : jsonReply({ value: 1 }),
      );

      const session = yield* openSession(garmin);

      assert.deepStrictEqual(yield* session.readJson(post, Reply), { value: 1 });
      assert.deepStrictEqual(
        garmin.calls.map(({ token }) => token),
        ["token-0", "token-1"],
      );
    }),
  );

  it.effect("expires the connection when the refreshed token is refused too", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(401));
      const session = yield* openSession(garmin);
      const error = yield* Effect.flip(session.readJson(get, Reply));

      assert.strictEqual(error._tag, "TelemetryProviderAuthError");
      assert.strictEqual(garmin.calls.length, 2);
      assert.deepStrictEqual(garmin.statuses, ["expired"]);
    }),
  );

  it.effect("expires the connection on a 403 only when the caller asks for it", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => emptyReply(403));
      const lenient = yield* openSession(garmin, "reject");
      const rejected = yield* Effect.flip(lenient.readJson(get, Reply));

      assert.strictEqual(rejected._tag, "GarminRequestRejectedError");
      assert.deepStrictEqual(garmin.statuses, []);

      const strict = yield* openSession(garmin, "expireConnection");
      const refused = yield* Effect.flip(strict.readJson(get, Reply));

      assert.strictEqual(refused._tag, "TelemetryProviderAuthError");
      assert.deepStrictEqual(garmin.statuses, ["expired"]);
    }),
  );

  it.live("exchanges the token once for concurrent requests of separate sessions", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(({ token }) =>
        token === "token-0" ? emptyReply(401) : jsonReply({ value: 1 }),
      );

      const sessions = [yield* openSession(garmin), yield* openSession(garmin)];

      const replies = yield* Effect.all(
        sessions.flatMap((session) => [session.readJson(get, Reply), session.readJson(get, Reply)]),
        { concurrency: 4 },
      );

      assert.deepStrictEqual(
        replies,
        replies.map(() => ({ value: 1 })),
      );
      assert.deepStrictEqual(garmin.exchanged, ["token-1"]);
    }),
  );

  it.effect("refreshes an expired token before the first request", () =>
    Effect.gen(function* () {
      const garmin = yield* makeGarminConnect(() => jsonReply({ value: 1 }));

      yield* TestClock.setTime(DateTime.makeUnsafe("2099-01-02T00:00:00.000Z").epochMilliseconds);

      const session = yield* openSession(garmin);

      yield* session.readJson(get, Reply);

      assert.deepStrictEqual(
        garmin.calls.map(({ token }) => token),
        ["token-1"],
      );
    }),
  );
});
