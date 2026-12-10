import {
  Barcode,
  CatalogProduct,
  CatalogSlug,
  ProductName,
} from "@body-os/domain/nutrition/catalog-product";
import { FoodDay, foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { FoodSearch, SearchQuery } from "@body-os/domain/nutrition/food-search";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { NutritionValuesInconsistentError } from "@body-os/domain/nutrition/nutrition.errors";
import { CookedWeightTooLowError } from "@body-os/domain/nutrition/nutrition.errors";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { ingredientOfEntry, Recipe, recipeOf } from "@body-os/domain/nutrition/recipe";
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
import { CheckIns, Drinks } from "../context/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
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

  it.effect("finds a verified Catalog Product by its slug code", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const slug = CatalogSlug.make("jablko");

      const apple = new CatalogProduct({
        barcode: slug,
        name: ProductName.make("Jabłko"),
        brand: null,
        nutritionBasis: "g",
        nutritionValues: new NutritionValues({
          calories: 52,
          protein: 0.3,
          carbohydrates: 11.4,
          fat: 0.2,
          sugars: 10.4,
          saturatedFat: null,
          fibre: 2.4,
          salt: null,
        }),
        servings: [],
        verified: true,
        attribution: "ANSES Ciqual 2025",
      });

      const answer = JSON.stringify({
        product: yield* Schema.encodeEffect(CatalogProduct)(apple),
      });

      const found = yield* NutritionClient.use((client) => client.findProductByBarcode(slug)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => json(200, answer)))),
      );

      const [request] = yield* Ref.get(seen);
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(new URL(request?.url ?? "").pathname, "/api/nutrition/products/jablko");
      assert.deepStrictEqual(found, apple);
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

const kefirRecipeId = RecipeId.make("0b6c1e4a-7d2f-4c3b-8a9e-1f2d3c4b5a69");

const kefirRecipe = recipeOf({
  id: kefirRecipeId,
  name: ProductName.make("Kefir z owsianką"),
  ingredients: [ingredientOfEntry(kefir)],
  cookedWeight: 250,
  servingCount: 2,
});

const KEFIR_RECIPE = JSON.stringify(Schema.encodeSync(Recipe)(kefirRecipe));

const requestsOf = (seen: Ref.Ref<ReadonlyArray<Seen>>) =>
  Effect.map(Ref.get(seen), (requests) =>
    requests.map(({ method, url, body }) => [
      method,
      new URL(url).pathname,
      body === "" ? null : JSON.parse(body),
    ]),
  );

describe("NutritionHttpClientLayer for Recipes", () => {
  it.effect("creates, updates and deletes a Recipe at its own path", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);
      const food = yield* Schema.encodeEffect(FoodReference)(kefir.food);

      const details = {
        name: kefirRecipe.name,
        ingredients: [{ food: kefir.food, amount: 250, serving: null }] as const,
        cookedWeight: 250,
        servingCount: 2,
      };

      const created = yield* NutritionClient.use((client) => client.createRecipe(details)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => json(201, KEFIR_RECIPE)))),
      );

      yield* NutritionClient.use((client) =>
        client.updateRecipe({ id: kefirRecipeId, ...details, servingCount: 3 }),
      ).pipe(Effect.provide(nutrition(apiAnswering(seen, () => json(200, KEFIR_RECIPE)))));

      yield* NutritionClient.use((client) => client.deleteRecipe(kefirRecipeId)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => new Response(null, { status: 204 })))),
      );

      const body = { ...details, ingredients: [{ food, amount: 250, serving: null }] };

      assert.deepStrictEqual(yield* requestsOf(seen), [
        ["POST", "/api/nutrition/recipes", body],
        ["PUT", `/api/nutrition/recipes/${kefirRecipeId}`, { ...body, servingCount: 3 }],
        ["DELETE", `/api/nutrition/recipes/${kefirRecipeId}`, null],
      ]);
      assert.strictEqual(created.servingIntake.calories, kefirRecipe.servingIntake.calories);
    }),
  );

  it.effect("saves a Meal as a Recipe by its Day and Meal", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const saved = yield* NutritionClient.use((client) =>
        client.createRecipeFromMeal({
          day: sunday,
          meal: "lunch",
          name: kefirRecipe.name,
          cookedWeight: 250,
          servingCount: 2,
        }),
      ).pipe(Effect.provide(nutrition(apiAnswering(seen, () => json(201, KEFIR_RECIPE)))));

      assert.deepStrictEqual(yield* requestsOf(seen), [
        [
          "POST",
          "/api/nutrition/recipes/from-meal",
          {
            day: "2026-12-06",
            meal: "lunch",
            name: "Kefir z owsianką",
            cookedWeight: 250,
            servingCount: 2,
          },
        ],
      ]);
      assert.strictEqual(saved.id, kefirRecipeId);
    }),
  );

  it.effect("fails with the minimum when the Cooked Weight is too low", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const tooLight = yield* NutritionClient.use((client) =>
        client.createRecipeFromMeal({
          day: sunday,
          meal: "lunch",
          name: kefirRecipe.name,
          cookedWeight: 5,
        }),
      ).pipe(
        Effect.provide(
          nutrition(
            apiAnswering(seen, () =>
              json(422, '{"_tag":"CookedWeightTooLowError","cookedWeight":5,"minimum":23}'),
            ),
          ),
        ),
        Effect.flip,
      );

      assert.deepStrictEqual(
        tooLight,
        new CookedWeightTooLowError({ cookedWeight: 5, minimum: 23 }),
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
                  Layer.mock(Drinks, {}),
                  Layer.mock(SignInMethodsClient, {}),
                  Layer.mock(McpClientDirectory, {}),
                  Layer.mock(TelemetryClient, {}),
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
                Layer.mock(Drinks, {}),
                Layer.mock(SignInMethodsClient, {}),
                Layer.mock(McpClientDirectory, {}),
                Layer.mock(TelemetryClient, {}),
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

const twarogId = PersonalProductId.make("0b9a7c55-2f1e-4d3c-8b6a-5e4f3d2c1b0a");

const twarogValues = new NutritionValues({
  calories: 133,
  protein: 18,
  carbohydrates: 3.5,
  fat: 4,
  sugars: 3.5,
  saturatedFat: null,
  fibre: null,
  salt: 0.1,
});

const twarog = new PersonalProduct({
  id: twarogId,
  barcode: Barcode.make("5900820000165"),
  name: ProductName.make("Twaróg półtłusty"),
  brand: null,
  nutritionBasis: "g",
  nutritionValues: twarogValues,
  servings: [],
});

const TWAROG = JSON.stringify(Schema.encodeSync(PersonalProduct)(twarog));

describe("NutritionHttpClientLayer for Personal Products", () => {
  it.effect("creates, updates and deletes a Personal Product", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const api = nutrition(
        apiAnswering(seen, (url) => json(url.pathname.endsWith(twarogId) ? 200 : 201, TWAROG)),
      );

      const details = {
        name: twarog.name,
        barcode: twarog.barcode,
        nutritionBasis: twarog.nutritionBasis,
        nutritionValues: twarogValues,
      };

      const created = yield* NutritionClient.use((client) =>
        client.createPersonalProduct(details),
      ).pipe(Effect.provide(api));

      yield* NutritionClient.use((client) =>
        client.updatePersonalProduct({ id: twarogId, ...details }),
      ).pipe(Effect.provide(api));

      yield* NutritionClient.use((client) => client.deletePersonalProduct(twarogId)).pipe(
        Effect.provide(nutrition(apiAnswering(seen, () => new Response(null, { status: 204 })))),
      );

      const requests = yield* Ref.get(seen);
      assert.strictEqual(created.id, twarogId);
      assert.deepStrictEqual(
        requests.map(({ method, url }) => `${method} ${new URL(url).pathname}`),
        [
          "POST /api/nutrition/personal-products",
          `PUT /api/nutrition/personal-products/${twarogId}`,
          `DELETE /api/nutrition/personal-products/${twarogId}`,
        ],
      );
      assert.deepStrictEqual(JSON.parse(requests[0]?.body ?? "null"), {
        name: "Twaróg półtłusty",
        barcode: "5900820000165",
        nutritionBasis: "g",
        nutritionValues: {
          calories: 133,
          protein: 18,
          carbohydrates: 3.5,
          fat: 4,
          sugars: 3.5,
          saturatedFat: null,
          fibre: null,
          salt: 0.1,
        },
      });
    }),
  );

  it.effect("names the field the api found inconsistent", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Seen>>([]);

      const refusal = JSON.stringify(
        yield* Schema.encodeEffect(NutritionValuesInconsistentError)(
          new NutritionValuesInconsistentError({ field: "calories", actual: 300, expected: 122 }),
        ),
      );

      const error = yield* NutritionClient.use((client) =>
        client.createPersonalProduct({
          name: twarog.name,
          nutritionBasis: "g",
          nutritionValues: twarogValues,
        }),
      ).pipe(Effect.flip, Effect.provide(nutrition(apiAnswering(seen, () => json(422, refusal)))));

      assert.deepStrictEqual(
        Match.value(error).pipe(
          Match.tag("NutritionValuesInconsistentError", ({ field, actual, expected }) => [
            field,
            actual,
            expected,
          ]),
          Match.orElse(({ _tag }) => [_tag]),
        ),
        ["calories", 300, 122],
      );
    }),
  );
});
