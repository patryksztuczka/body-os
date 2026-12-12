import { CatalogImportStore } from "@body-os/core/nutrition";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { foodReferenceOf } from "@body-os/domain/nutrition/food";
import type { Food } from "@body-os/domain/nutrition/food";
import { DayClosure, FoodDay, FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { FoodEntry } from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { FoodSearch, FoodSearchSection } from "@body-os/domain/nutrition/food-search";
import { NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema, Stream } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const serve = serveApp(TelemetryProviderUnused);

const BOB = "Bearer bob-token";

const TWAROG = "5900820000165";

const SKYR = "5900820021474";

const get = (cookie: SessionCookie, path: string) =>
  new Request(`http://localhost/api/nutrition${path}`, { headers: { cookie } });

const write = (cookie: SessionCookie, method: "POST" | "PUT" | "PATCH", path: string, body: Json) =>
  new Request(`http://localhost/api/nutrition${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const remove = (cookie: SessionCookie, path: string) =>
  new Request(`http://localhost/api/nutrition${path}`, { method: "DELETE", headers: { cookie } });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const Logged = Schema.Struct({ entries: Schema.Array(FoodEntry) });

const FoodDays = Schema.Struct({ days: Schema.Array(FoodDaySummary) });

const RecentFoods = Schema.Struct({ foods: Schema.Array(RecentFood) });

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const entryId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const catalog = (barcode: string) =>
  FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make(barcode) });

const logFood = (cookie: SessionCookie, entries: ReadonlyArray<{ readonly [key: string]: Json }>) =>
  write(cookie, "POST", "/food-entries", { entries });

const foodDay = (cookie: SessionCookie, day: string) =>
  Effect.gen(function* () {
    const handler = yield* serve;

    return yield* json(FoodDay, yield* send(handler, get(cookie, `/food-days/${day}`)));
  });

const layerCatalog = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    yield* store.replace(
      Stream.fromIterable(
        [
          {
            barcode: TWAROG,
            name: "Twaróg półtłusty",
            brand: "Piątnica",
            calories: 133,
            uniqueScans: 41,
          },
          { barcode: SKYR, name: "Skyr naturalny", brand: "Piątnica", uniqueScans: 87 },
        ].map(catalogProductRecord),
      ),
    );
  }),
).pipe(Layer.provide(CatalogImportRepository.layer), Layer.provideMerge(layerSeededPostgres));

describe("Food Days on Postgres", () => {
  layer(layerCatalog)((it) => {
    it.effect("logs a Food Entry once when the same id is sent again", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const entry = {
          id: entryId(1),
          food: catalog(TWAROG),
          amount: 300,
          serving: { name: "Opakowanie", count: 1.5 },
          eatenAt: "2026-11-02T19:30:00+01:00",
        };

        const first = yield* send(handler, logFood("session=alice", [entry]));
        const again = yield* send(handler, logFood("session=alice", [{ ...entry, amount: 999 }]));
        const day = yield* foodDay("session=alice", "2026-11-02");

        assert.strictEqual(first.status, 201);
        assert.strictEqual(again.status, 201);
        assert.deepStrictEqual(
          (yield* json(Logged, again)).entries.map(({ amount }) => amount),
          [300],
        );
        assert.deepStrictEqual(
          day.meals.map(({ meal, entries }) => [
            meal,
            entries.map(({ name, amountLabel, intake }) => [name, amountLabel, intake.calories]),
          ]),
          [["dinner", [["Twaróg półtłusty", "1,5 opakowania · 300 g", 399]]]],
        );
      }),
    );

    it.effect("changes, moves and deletes Food Entries and moves a whole Meal", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          logFood("session=alice", [
            {
              id: entryId(10),
              food: catalog(TWAROG),
              amount: 200,
              eatenAt: "2026-11-03T13:00:00+01:00",
            },
            {
              id: entryId(11),
              food: catalog(SKYR),
              amount: 150,
              eatenAt: "2026-11-03T13:20:00+01:00",
            },
            {
              id: entryId(12),
              food: catalog(SKYR),
              amount: 150,
              eatenAt: "2026-11-03T08:00:00+01:00",
            },
          ]),
        );

        const changed = yield* json(
          FoodEntry,
          yield* send(
            handler,
            write("session=alice", "PATCH", `/food-entries/${entryId(10)}`, {
              amount: 100,
              serving: { name: "Opakowanie", count: 0.5 },
              meal: "dinner",
            }),
          ),
        );

        const moved = yield* send(
          handler,
          write("session=alice", "PATCH", `/food-entries/${entryId(12)}`, {
            eatenAt: "2026-11-04T08:00:00+01:00",
          }),
        );

        const mealMoved = yield* json(
          Logged,
          yield* send(
            handler,
            write("session=alice", "PUT", "/food-days/2026-11-03/meals/lunch", {
              eatenAt: "2026-11-03T12:00:00+01:00",
            }),
          ),
        );

        const deleted = yield* send(
          handler,
          remove("session=alice", `/food-entries/${entryId(11)}`),
        );

        const deletedAgain = yield* send(
          handler,
          remove("session=alice", `/food-entries/${entryId(11)}`),
        );

        const missing = yield* send(
          handler,
          write("session=alice", "PATCH", `/food-entries/${entryId(19)}`, { meal: "lunch" }),
        );

        const third = yield* foodDay("session=alice", "2026-11-03");
        const fourth = yield* foodDay("session=alice", "2026-11-04");

        assert.deepStrictEqual(
          [changed.meal, changed.amount, changed.serving?.count, changed.nutritionValues.calories],
          ["dinner", 100, 0.5, 133],
        );
        assert.strictEqual(moved.status, 200);
        assert.deepStrictEqual(
          mealMoved.entries.map(({ eatenAt }) => DateTime.formatIsoZoned(eatenAt)),
          ["2026-11-03T12:00:00.000+01:00"],
        );
        assert.deepStrictEqual([deleted.status, deletedAgain.status], [204, 204]);
        assert.deepStrictEqual(
          [missing.status, (yield* json(ErrorTag, missing))._tag],
          [404, "FoodEntryNotFoundError"],
        );
        assert.deepStrictEqual(
          third.meals.map(({ meal, entries }) => [meal, entries.map(({ amount }) => amount)]),
          [["dinner", [100]]],
        );
        assert.deepStrictEqual(
          fourth.meals.map(({ meal, eatenAt }) => [meal, DateTime.formatIsoZoned(eatenAt)]),
          [["breakfast", "2026-11-04T08:00:00.000+01:00"]],
        );
      }),
    );

    it.effect("closes a Day, refuses new entries on it, and reopens it", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const breakfast = {
          id: entryId(20),
          food: catalog(SKYR),
          amount: 150,
          eatenAt: "2026-11-05T08:00:00+01:00",
        };

        const empty = yield* send(
          handler,
          write("session=alice", "PUT", "/food-days/2026-11-05/closure", {}),
        );

        yield* send(handler, logFood("session=alice", [breakfast]));

        const closure = yield* json(
          DayClosure,
          yield* send(handler, write("session=alice", "PUT", "/food-days/2026-11-05/closure", {})),
        );

        const closedAgain = yield* json(
          DayClosure,
          yield* send(handler, write("session=alice", "PUT", "/food-days/2026-11-05/closure", {})),
        );

        const retried = yield* send(handler, logFood("session=alice", [breakfast]));

        const refused = yield* send(
          handler,
          logFood("session=alice", [{ ...breakfast, id: entryId(21) }]),
        );

        const closedDay = yield* foodDay("session=alice", "2026-11-05");

        const reopened = yield* send(
          handler,
          remove("session=alice", "/food-days/2026-11-05/closure"),
        );

        const accepted = yield* send(
          handler,
          logFood("session=alice", [{ ...breakfast, id: entryId(21) }]),
        );

        const openDay = yield* foodDay("session=alice", "2026-11-05");

        assert.deepStrictEqual(
          [empty.status, (yield* json(ErrorTag, empty))._tag],
          [422, "FoodDayEmptyError"],
        );
        assert.strictEqual(closure.day, "2026-11-05");
        assert.deepStrictEqual(closedAgain.closedAt, closure.closedAt);
        assert.strictEqual(retried.status, 201);
        assert.deepStrictEqual(
          [refused.status, (yield* json(ErrorTag, refused))._tag],
          [409, "FoodDayClosedError"],
        );
        assert.deepStrictEqual(closedDay.closedAt, closure.closedAt);
        assert.strictEqual(reopened.status, 204);
        assert.strictEqual(accepted.status, 201);
        assert.isNull(openDay.closedAt);
        assert.strictEqual(openDay.meals[0]?.entries.length, 2);
      }),
    );

    it.effect("applies the Starting Goal from today and a new goal from tomorrow", () =>
      Effect.gen(function* () {
        const handler = yield* serve;
        const goal = { calories: 2450, proteinPerKilogram: 1.8, referenceWeight: 82 };

        const starting = yield* json(
          NutritionGoal,
          yield* send(
            handler,
            write("session=bob", "PUT", "/nutrition-goal", { day: "2026-11-01", ...goal }),
          ),
        );

        const corrected = yield* json(
          NutritionGoal,
          yield* send(
            handler,
            write("session=bob", "PUT", "/nutrition-goal", {
              day: "2026-11-01",
              ...goal,
              calories: 2400,
            }),
          ),
        );

        const next = yield* json(
          NutritionGoal,
          yield* send(
            handler,
            write("session=bob", "PUT", "/nutrition-goal", {
              day: "2026-11-02",
              calories: 2350,
              proteinPerKilogram: 2,
              referenceWeight: 82,
              pace: -0.25,
            }),
          ),
        );

        yield* send(
          handler,
          logFood("session=bob", [
            {
              id: entryId(30),
              food: catalog(TWAROG),
              amount: 200,
              eatenAt: "2026-11-02T19:30:00+01:00",
            },
          ]),
        );
        yield* send(handler, write("session=bob", "PUT", "/food-days/2026-11-02/closure", {}));

        const days = yield* json(
          FoodDays,
          yield* send(handler, get("session=bob", "/food-days?from=2026-10-31&to=2026-11-03")),
        );

        const tooLong = yield* send(
          handler,
          get("session=bob", "/food-days?from=2025-01-01&to=2026-11-03"),
        );

        const second = yield* foodDay("session=bob", "2026-11-02");

        assert.deepStrictEqual(
          [starting.appliesFrom, corrected.appliesFrom, next.appliesFrom],
          ["2026-11-01", "2026-11-01", "2026-11-03"],
        );
        assert.deepStrictEqual(
          [next.targets.protein, next.targets.fat, next.targets.carbohydrates, next.targets.fibre],
          [165, 75, 255, 30],
        );
        assert.deepStrictEqual(
          days.days.map(({ day, intake, full, goal: inForce }) => [
            day,
            intake.calories,
            full,
            inForce?.calories ?? null,
          ]),
          [
            ["2026-10-31", 0, false, null],
            ["2026-11-01", 0, false, 2400],
            ["2026-11-02", 266, true, 2400],
            ["2026-11-03", 0, false, 2350],
          ],
        );
        assert.deepStrictEqual(
          [tooLong.status, (yield* json(ErrorTag, tooLong))._tag],
          [422, "FoodDayRangeInvalidError"],
        );
        assert.deepStrictEqual(
          [second.remaining, second.intake.protein, second.proteinPerKilogram],
          [2400 - 266, 20, 0.2],
        );
      }),
    );

    it.effect(
      "revises today's Nutrition Goal with effective 'today', clears queued tomorrow goal, and leaves past days untouched",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;
          const base = { proteinPerKilogram: 1.8, referenceWeight: 82 };

          yield* send(
            handler,
            write("session=alice", "PUT", "/nutrition-goal", {
              day: "2026-12-01",
              calories: 2450,
              ...base,
            }),
          );

          const queued = yield* json(
            NutritionGoal,
            yield* send(
              handler,
              write("session=alice", "PUT", "/nutrition-goal", {
                day: "2026-12-02",
                calories: 2350,
                ...base,
              }),
            ),
          );

          const revised = yield* json(
            NutritionGoal,
            yield* send(
              handler,
              write("session=alice", "PUT", "/nutrition-goal", {
                day: "2026-12-02",
                calories: 2200,
                proteinPerKilogram: 2,
                referenceWeight: 82,
                pace: -0.5,
                effective: "today",
              }),
            ),
          );

          const days = yield* json(
            FoodDays,
            yield* send(handler, get("session=alice", "/food-days?from=2026-12-01&to=2026-12-03")),
          );

          const todayDay = yield* foodDay("session=alice", "2026-12-02");
          const tomorrowDay = yield* foodDay("session=alice", "2026-12-03");

          assert.strictEqual(queued.appliesFrom, "2026-12-03");
          assert.strictEqual(revised.appliesFrom, "2026-12-02");
          assert.deepStrictEqual(
            days.days.map(({ day, goal: inForce }) => [day, inForce?.calories ?? null]),
            [
              [Day.make("2026-12-01"), 2450],
              [Day.make("2026-12-02"), 2200],
              [Day.make("2026-12-03"), 2200],
            ],
          );
          assert.strictEqual(todayDay.goal?.calories, 2200);
          assert.strictEqual(tomorrowDay.goal?.calories, 2200);
        }),
    );

    it.effect(
      "lets an assistant log '200 g twarogu na kolację' with search_products and log_food alone",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          const searched = yield* read(
            ToolResult(FoodSearch),
            yield* send(handler, callTool(BOB, "body_os.search_products", { query: "twarog" })),
          );

          const [twarog] = searched.result.structuredContent.sections.flatMap(
            (section): ReadonlyArray<Food> =>
              FoodSearchSection.match(section, {
                RecipesSection: ({ recipes }) => recipes,
                PersonalProductsSection: ({ products }) => products,
                EatenBeforeSection: ({ foods }) => foods.map(({ food }) => food),
                CatalogSection: ({ products }) => products,
              }),
          );

          const logged = yield* read(
            ToolResult(Logged),
            yield* send(
              handler,
              callTool(BOB, "body_os.log_food", {
                entries: [
                  {
                    id: entryId(40),
                    food: twarog === undefined ? null : foodReferenceOf(twarog),
                    amount: 200,
                    meal: "dinner",
                  },
                ],
              }),
            ),
          );

          const [entry] = logged.result.structuredContent.entries;
          const day = yield* foodDay("session=bob", entry?.day ?? "");

          assert.deepStrictEqual(
            [entry?.name, entry?.meal, entry?.amount, entry?.food],
            ["Twaróg półtłusty", "dinner", 200, catalog(TWAROG)],
          );
          assert.deepStrictEqual(
            day.meals
              .filter(({ meal }) => meal === "dinner")
              .flatMap(({ entries }) => entries.map(({ id, intake }) => [id, intake.calories])),
            [[entryId(40), 266]],
          );
        }),
    );

    it.effect("offers what the User ate before in Recent Foods and in the search", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* send(
          handler,
          logFood("session=alice", [
            {
              id: entryId(50),
              food: catalog(SKYR),
              amount: 150,
              serving: { name: "Kubek", count: 1 },
            },
          ]),
        );

        const recent = yield* json(
          RecentFoods,
          yield* send(handler, get("session=alice", "/recent-foods?limit=5")),
        );

        const search = yield* json(
          FoodSearch,
          yield* send(handler, get("session=alice", "/products?query=skyr")),
        );

        assert.deepStrictEqual(
          recent.foods.map(
            ({ food, amount, serving }) => `${food.name} ${amount} ${serving?.name}`,
          ),
          ["Skyr naturalny 150 Kubek"],
        );
        assert.deepStrictEqual(
          search.sections.map((section) =>
            FoodSearchSection.match(section, {
              RecipesSection: ({ count }) => [section._tag, count],
              PersonalProductsSection: ({ count }) => [section._tag, count],
              EatenBeforeSection: ({ count, foods }) => [
                section._tag,
                count,
                foods.map(({ food, amount }) => `${food.name} ${amount}`),
              ],
              CatalogSection: ({ count, products }) => [
                section._tag,
                count,
                products.map(({ name }) => name),
              ],
            }),
          ),
          [
            ["RecipesSection", 0],
            ["PersonalProductsSection", 0],
            ["EatenBeforeSection", 1, ["Skyr naturalny 150"]],
            ["CatalogSection", 0, []],
          ],
        );
      }),
    );
  });
});
