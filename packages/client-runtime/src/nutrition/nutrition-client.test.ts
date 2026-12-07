import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { FoodDay, foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { FoodSearch, SearchQuery } from "@body-os/domain/nutrition/food-search";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Duration, Effect, Layer, Match, Random, Ref, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { HttpBody } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { CheckIns } from "../context/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TrainingClient } from "../training/index.ts";
import { NutritionClient, NutritionHttpClientLayer } from "./nutrition-client.ts";
import {
  deleteFoodEntryAfterUndoWindow,
  foodEntryDeletions,
  logFood,
  undoFoodEntryDeletion,
} from "./nutrition.atoms.ts";

type Seen = { readonly method: string; readonly url: string; readonly body: string };

const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

const textOf = (body: HttpBody.HttpBody) =>
  Match.value(body).pipe(
    Match.tag("Uint8Array", ({ body: bytes }) => new TextDecoder().decode(bytes)),
    Match.orElse(() => ""),
  );

const apiAnswering = (seen: Ref.Ref<ReadonlyArray<Seen>>, response: (url: URL) => Response) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Ref.update(seen, (requests) => [
        ...requests,
        { method: request.method, url: url.href, body: textOf(request.body) },
      ]).pipe(Effect.as(HttpClientResponse.fromWeb(request, response(url)))),
    ),
  );

const nutrition = (httpClient: Layer.Layer<HttpClient.HttpClient>) =>
  NutritionHttpClientLayer.pipe(
    Layer.provide([
      ApiOrigin.layer("http://api.test"),
      httpClient,
      Layer.succeed(SessionExpiry, { expire: Effect.void }),
    ]),
  );

const sunday = Day.make("2026-12-06");

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const kefirId = FoodEntryId.make("6f1d8a3e-1c2b-4f5a-9e7d-2b3c4d5e6f70");

const kefir = new FoodEntry({
  id: kefirId,
  day: sunday,
  meal: "lunch",
  eatenAt: DateTime.makeZonedUnsafe("2026-12-06T12:40:00+01:00", { timeZone: WARSAW_WINTER }),
  food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") }),
  name: ProductName.make("Kefir naturalny"),
  brand: null,
  amount: 250,
  serving: null,
  nutritionBasis: "ml",
  nutritionValues: new NutritionValues({
    calories: 40,
    protein: 3.2,
    carbohydrates: 4.5,
    fat: 1.5,
    sugars: null,
    saturatedFat: null,
    fibre: null,
    salt: null,
  }),
});

const lunchDay = foodDayOf({ day: sunday, entries: [kefir], goal: null, closedAt: null });

const LUNCH_DAY = JSON.stringify(Schema.encodeSync(FoodDay)(lunchDay));

const KEFIR = JSON.stringify(Schema.encodeSync(FoodEntry)(kefir));

describe("NutritionHttpClientLayer", () => {
  it.effect("reads a Food Day by its Day", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const found = yield* NutritionClient.use((client) => client.getFoodDay(sunday)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => json(200, LUNCH_DAY)))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => [method, url]),
        [["GET", "http://api.test/api/nutrition/food-days/2026-12-06"]],
      );
      assert.deepStrictEqual(
        found.meals.map((meal) => [meal.meal, meal.intake.calories]),
        [["lunch", 100]],
      );
    }),
  );

  it.effect("patches a Food Entry with an Eaten At that keeps the User's offset", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      yield* NutritionClient.use((client) =>
        client.updateFoodEntry({
          id: kefirId,
          meal: "dinner",
          eatenAt: DateTime.makeZonedUnsafe("2026-12-06T19:30:00+01:00", {
            timeZone: WARSAW_WINTER,
          }),
        }),
      ).pipe(Effect.provide(nutrition(apiAnswering(seen, () => json(200, KEFIR)))));

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PATCH");
      assert.strictEqual(request?.url, `http://api.test/api/nutrition/food-entries/${kefirId}`);
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        meal: "dinner",
        eatenAt: "2026-12-06T19:30:00.000+01:00",
      });
    }),
  );

  it.effect("sets a Nutrition Goal for the User's today with its Pace", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const goal = yield* NutritionClient.use((client) =>
        client.setNutritionGoal({
          day: sunday,
          calories: 2350,
          proteinPerKilogram: 2,
          referenceWeight: 82,
          pace: -0.25,
        }),
      ).pipe(
        Effect.provide(
          nutrition(
            apiAnswering(seen, () =>
              json(
                200,
                JSON.stringify({
                  calories: 2350,
                  proteinPerKilogram: 2,
                  referenceWeight: 82,
                  pace: -0.25,
                  appliesFrom: "2026-12-07",
                  setAt: "2026-12-06T20:40:00.000Z",
                  targets: { protein: 165, fat: 75, carbohydrates: 255, fibre: 30 },
                }),
              ),
            ),
          ),
        ),
      );

      const [request] = yield* Ref.get(seen);

      assert.strictEqual(request?.method, "PUT");
      assert.strictEqual(request?.url, "http://api.test/api/nutrition/nutrition-goal");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        day: "2026-12-06",
        calories: 2350,
        proteinPerKilogram: 2,
        referenceWeight: 82,
        pace: -0.25,
      });
      assert.strictEqual(goal.appliesFrom, "2026-12-07");
    }),
  );

  it.effect("closes and reopens a Day", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const api = nutrition(
        apiAnswering(seen, () =>
          json(200, '{"day":"2026-12-06","closedAt":"2026-12-06T20:40:00.000Z"}'),
        ),
      );

      yield* NutritionClient.use((client) => client.closeFoodDay(sunday)).pipe(Effect.provide(api));
      yield* NutritionClient.use((client) => client.reopenFoodDay(sunday)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => new Response(null, { status: 204 })))),
      );

      assert.deepStrictEqual(
        (yield* Ref.get(seen)).map(({ method, url }) => `${method} ${new URL(url).pathname}`),
        [
          "PUT /api/nutrition/food-days/2026-12-06/closure",
          "DELETE /api/nutrition/food-days/2026-12-06/closure",
        ],
      );
    }),
  );
});

describe("NutritionHttpClientLayer for adding food", () => {
  it.effect("searches by the query in the URL", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const query = SearchQuery.make("twaróg");

      const answer = JSON.stringify(
        yield* Schema.encodeEffect(FoodSearch)(new FoodSearch({ query, sections: [] })),
      );

      const found = yield* NutritionClient.use((client) => client.searchProducts(query)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => json(200, answer)))),
      );

      const [request] = yield* Ref.get(seen);
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(new URL(request?.url ?? "").pathname, "/api/nutrition/products");
      assert.strictEqual(new URL(request?.url ?? "").searchParams.get("query"), "twaróg");
      assert.deepStrictEqual(found.sections, []);
    }),
  );

  it.effect("logs entries with the ids it was given", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const logged = yield* NutritionClient.use((client) =>
        client.logFood([{ id: kefirId, food: kefir.food, amount: 250 }]),
      ).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => json(201, `{"entries":[${KEFIR}]}`)))),
      );

      const [request] = yield* Ref.get(seen);
      const food = yield* Schema.encodeEffect(FoodReference)(kefir.food);
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(new URL(request?.url ?? "").pathname, "/api/nutrition/food-entries");
      assert.deepStrictEqual(JSON.parse(request?.body ?? "null"), {
        entries: [{ id: kefirId, food, amount: 250 }],
      });
      assert.deepStrictEqual(
        logged.map(({ id }) => id),
        [kefirId],
      );
    }),
  );
});

describe("logFood", () => {
  it.effect("gives every entry its own new UUID", () =>
    Effect.gen(function* () {
      const sent = yield* Ref.make<ReadonlyArray<string>>([]);
      const testServices = yield* Effect.context<never>();

      const registry = yield* Effect.acquireRelease(
        Effect.sync(() =>
          AtomRegistry.make({
            initialValues: [
              Atom.initialValue(
                clientLayer,
                Layer.mergeAll(
                  Layer.succeedContext(testServices),
                  Layer.mock(NutritionClient, {
                    logFood: (entries) =>
                      Ref.update(sent, (ids) => [...ids, ...entries.map(({ id }) => id)]).pipe(
                        Effect.as([]),
                      ),
                  }),
                  Layer.mock(BodyClient, {}),
                  Layer.mock(CheckIns, {}),
                  Layer.mock(DiagnosticsClient, {}),
                  Layer.mock(SignInMethodsClient, {}),
                  Layer.mock(McpClientDirectory, {}),
                  Layer.mock(TrainingClient, {}),
                ),
              ),
            ],
          }),
        ),
        (made) => Effect.sync(() => made.dispose()),
      );

      registry.mount(logFood);
      registry.set(logFood, [
        { food: kefir.food, amount: 250 },
        { food: kefir.food, amount: 100 },
      ]);
      yield* Effect.yieldNow;
      yield* Effect.yieldNow;
      const ids = yield* Ref.get(sent);
      assert.strictEqual(ids.length, 2);
      assert.isTrue(ids.every((id) => Schema.is(FoodEntryId)(id)));
      assert.isTrue(
        ids.every((id) =>
          /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id),
        ),
      );
      assert.notStrictEqual(ids[0], ids[1]);
    }).pipe(Random.withSeed("log-food")),
  );
});

describe("deleteFoodEntryAfterUndoWindow", () => {
  const registryDeleting = Effect.fnUntraced(function* (deleted: Ref.Ref<ReadonlyArray<string>>) {
    const testServices = yield* Effect.context<never>();

    return yield* Effect.acquireRelease(
      Effect.sync(() =>
        AtomRegistry.make({
          initialValues: [
            Atom.initialValue(
              clientLayer,
              Layer.mergeAll(
                Layer.succeedContext(testServices),
                Layer.mock(NutritionClient, {
                  deleteFoodEntry: (id) => Ref.update(deleted, (ids) => [...ids, id]),
                }),
                Layer.mock(BodyClient, {}),
                Layer.mock(CheckIns, {}),
                Layer.mock(DiagnosticsClient, {}),
                Layer.mock(SignInMethodsClient, {}),
                Layer.mock(McpClientDirectory, {}),
                Layer.mock(TrainingClient, {}),
              ),
            ),
          ],
        }),
      ),
      (registry) => Effect.sync(() => registry.dispose()),
    );
  });

  const kefirOnDay = lunchDay.meals.flatMap((meal) => meal.entries).at(0);

  const passing = (duration: Duration.Input) =>
    TestClock.adjust(duration).pipe(
      Effect.andThen(Effect.yieldNow),
      Effect.andThen(Effect.yieldNow),
    );

  it.effect("deletes the entry only once the five seconds have passed", () =>
    Effect.gen(function* () {
      const deleted = yield* Ref.make<ReadonlyArray<string>>([]);
      const registry = yield* registryDeleting(deleted);

      assert.isDefined(kefirOnDay);

      registry.mount(deleteFoodEntryAfterUndoWindow);
      registry.set(deleteFoodEntryAfterUndoWindow, kefirOnDay);

      assert.deepStrictEqual(
        registry
          .get(foodEntryDeletions)
          .map(({ entry, secondsLeft, sent }) => [entry.id, secondsLeft, sent]),
        [[kefirId, 5, false]],
      );

      yield* passing("2 seconds");

      assert.deepStrictEqual(
        registry.get(foodEntryDeletions).map(({ secondsLeft }) => secondsLeft),
        [3],
      );

      yield* passing("2 seconds");

      assert.deepStrictEqual(yield* Ref.get(deleted), []);

      yield* passing("1 second");

      assert.deepStrictEqual(yield* Ref.get(deleted), [kefirId]);
      assert.deepStrictEqual(
        registry.get(foodEntryDeletions).map(({ sent }) => sent),
        [true],
      );
    }),
  );

  it.effect("deletes nothing when the User undoes it in time", () =>
    Effect.gen(function* () {
      const deleted = yield* Ref.make<ReadonlyArray<string>>([]);
      const registry = yield* registryDeleting(deleted);

      assert.isDefined(kefirOnDay);

      registry.mount(deleteFoodEntryAfterUndoWindow);
      registry.set(deleteFoodEntryAfterUndoWindow, kefirOnDay);

      yield* passing("2 seconds");

      registry.update(foodEntryDeletions, (deletions) => undoFoodEntryDeletion(deletions, kefirId));

      yield* passing("5 seconds");

      assert.deepStrictEqual(yield* Ref.get(deleted), []);
      assert.deepStrictEqual(registry.get(foodEntryDeletions), []);
    }),
  );
});
