import { Energy, Note, Tag } from "@body-os/domain/context/check-in";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Predicate, Ref } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { CheckIns, CheckInsHttpLayer } from "./check-ins.ts";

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

const checkIns = (
  httpClient: Layer.Layer<HttpClient.HttpClient>,
  expiry: Layer.Layer<SessionExpiry> = Layer.succeed(SessionExpiry, { expire: Effect.void }),
) =>
  CheckInsHttpLayer.pipe(Layer.provide([ApiOrigin.layer("http://api.test"), httpClient, expiry]));

const monday = Day.make("2026-12-07");

const savedCheckIn = {
  day: "2026-12-07",
  tags: ["sauna", "późna kolacja"],
  energy: 4,
  soreness: null,
  note: "Krótki sen",
  createdAt: "2026-12-07T20:00:00.000Z",
  updatedAt: "2026-12-07T21:00:00.000Z",
};

describe("CheckInsHttpLayer", () => {
  it.effect("reads the Check-in of a Day", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* CheckIns.use((client) => client.get(monday)).pipe(
        Effect.provide(checkIns(apiAnswering(seen, () => json(200, JSON.stringify(savedCheckIn))))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/context/check-ins/2026-12-07"]],
      );
      assert.deepStrictEqual(found.tags, [Tag.make("sauna"), Tag.make("późna kolacja")]);
      assert.strictEqual(found.energy, 4);
      assert.isNull(found.soreness);
      assert.strictEqual(found.note, "Krótki sen");
    }),
  );

  it.effect("fails with CheckInNotFoundError for a Day nobody logged", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const error = yield* CheckIns.use((client) => client.get(monday)).pipe(
        Effect.flip,
        Effect.provide(
          checkIns(
            apiAnswering(seen, () =>
              json(404, '{"_tag":"CheckInNotFoundError","day":"2026-12-07"}'),
            ),
          ),
        ),
      );

      assert.strictEqual(error._tag, "CheckInNotFoundError");
    }),
  );

  it.effect("logs a Check-in with PUT and only the fields given", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const saved = yield* CheckIns.use((client) =>
        client.log(monday, {
          tags: [Tag.make("sauna"), Tag.make("późna kolacja")],
          energy: Energy.make(4),
          note: Note.make("Krótki sen"),
        }),
      ).pipe(
        Effect.provide(checkIns(apiAnswering(seen, () => json(200, JSON.stringify(savedCheckIn))))),
      );

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, "http://api.test/api/context/check-ins/2026-12-07");
      assert.deepStrictEqual(JSON.parse(request?.body ?? ""), {
        tags: ["sauna", "późna kolacja"],
        energy: 4,
        note: "Krótki sen",
      });
      assert.strictEqual(saved.day, monday);
    }),
  );

  it.effect("lists the Check-ins of a range of Days", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* CheckIns.use((client) =>
        client.list(Day.make("2026-12-01"), monday),
      ).pipe(
        Effect.provide(
          checkIns(
            apiAnswering(seen, () => json(200, JSON.stringify({ checkIns: [savedCheckIn] }))),
          ),
        ),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ url }) => url),
        ["http://api.test/api/context/check-ins?from=2026-12-01&to=2026-12-07"],
      );
      assert.deepStrictEqual(
        found.map((checkIn) => checkIn.day),
        [monday],
      );
    }),
  );

  it.effect("lists the Tags a User can tap", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* CheckIns.use((client) => client.listTags).pipe(
        Effect.provide(
          checkIns(apiAnswering(seen, () => json(200, '{"tags":["alkohol","joga"]}'))),
        ),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ url }) => url),
        ["http://api.test/api/context/tags"],
      );
      assert.deepStrictEqual(found, [Tag.make("alkohol"), Tag.make("joga")]);
    }),
  );

  it.effect("passes a refused session through as UnauthorizedError and reports it", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const expiries = yield* Ref.make(0);

      const error = yield* CheckIns.use((client) => client.listTags).pipe(
        Effect.flip,
        Effect.provide(
          checkIns(
            apiAnswering(seen, () => json(401, '{"_tag":"UnauthorizedError"}')),
            countingExpiries(expiries),
          ),
        ),
      );

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(yield* Ref.get(expiries), 1);
    }),
  );

  it.effect("fails with CheckInsUnavailableError when the api cannot be reached", () =>
    Effect.gen(function* () {
      const expiries = yield* Ref.make(0);

      const error = yield* CheckIns.use((client) => client.log(monday, {})).pipe(
        Effect.flip,
        Effect.provide(checkIns(apiUnreachable, countingExpiries(expiries))),
      );

      assert.strictEqual(error._tag, "CheckInsUnavailableError");
      assert.strictEqual(yield* Ref.get(expiries), 0);
    }),
  );
});
