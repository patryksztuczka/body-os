import { CatalogImportStore } from "@body-os/core/nutrition";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { Food } from "@body-os/domain/nutrition/food";
import { FoodDay } from "@body-os/domain/nutrition/food-day";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { FoodSearch, FoodSearchSection } from "@body-os/domain/nutrition/food-search";
import { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { Recipe } from "@body-os/domain/nutrition/recipe";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";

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

const write = (cookie: SessionCookie, method: "POST" | "PUT", path: string, body: Json) =>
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

const Recipes = Schema.Struct({ recipes: Schema.Array(Recipe) });

const Favourites = Schema.Struct({ favourites: Schema.Array(Food) });

const RecentFoods = Schema.Struct({ foods: Schema.Array(RecentFood) });

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const entryId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const catalog = (barcode: string) =>
  FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make(barcode) });

const recipeReference = (recipe: Recipe) => FoodReference.cases.Recipe.make({ id: recipe.id });

const twarogWithSkyr = (name: string) => ({
  name,
  ingredients: [
    { food: catalog(TWAROG), amount: 300 },
    { food: catalog(SKYR), amount: 300 },
  ],
  cookedWeight: 600,
  servingCount: 3,
});

const createRecipe = (cookie: SessionCookie, body: Json) =>
  Effect.gen(function* () {
    const handler = yield* serve;
    const response = yield* send(handler, write(cookie, "POST", "/recipes", body));

    assert.strictEqual(response.status, 201);

    return yield* json(Recipe, response);
  });

const logFood = (cookie: SessionCookie, entries: ReadonlyArray<{ readonly [key: string]: Json }>) =>
  Effect.gen(function* () {
    const handler = yield* serve;
    const response = yield* send(handler, write(cookie, "POST", "/food-entries", { entries }));

    assert.strictEqual(response.status, 201);
  });

const foodDay = (cookie: SessionCookie, day: string) =>
  Effect.gen(function* () {
    const handler = yield* serve;

    return yield* json(FoodDay, yield* send(handler, get(cookie, `/food-days/${day}`)));
  });

const entriesOf = (day: FoodDay) =>
  day.meals.flatMap(({ meal, entries }) =>
    entries.map(({ name, amountLabel, intake }) => [meal, name, amountLabel, intake.calories]),
  );

const layerCatalog = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    yield* store.replace(
      Stream.fromIterable(
        [
          { barcode: TWAROG, name: "Twaróg półtłusty", brand: "Piątnica", calories: 133 },
          { barcode: SKYR, name: "Skyr naturalny", brand: "Piątnica", calories: 100 },
        ].map(catalogProductRecord),
      ),
    );
  }),
).pipe(Layer.provide(CatalogImportRepository.layer), Layer.provideMerge(layerSeededPostgres));

describe("Recipes on Postgres", () => {
  layer(layerCatalog)((it) => {
    it.effect("creates a Recipe and logs it by Serving and by grams", () =>
      Effect.gen(function* () {
        const recipe = yield* createRecipe("session=alice", twarogWithSkyr("Twaróg ze skyrem"));

        yield* logFood("session=alice", [
          {
            id: entryId(1),
            food: recipeReference(recipe),
            amount: 200,
            serving: { name: "Porcja", count: 1 },
            eatenAt: "2026-11-10T19:00:00+01:00",
          },
          {
            id: entryId(2),
            food: recipeReference(recipe),
            amount: 150,
            eatenAt: "2026-11-10T13:00:00+01:00",
          },
        ]);

        assert.deepStrictEqual(
          [recipe.intake.calories, recipe.nutritionValues.calories, recipe.servingIntake.calories],
          [699, 116.5, 233],
        );
        assert.deepStrictEqual(
          recipe.servings.map(({ name, amount }) => [name, amount]),
          [["Porcja", 200]],
        );
        assert.deepStrictEqual(entriesOf(yield* foodDay("session=alice", "2026-11-10")), [
          ["lunch", "Twaróg ze skyrem", "150 g", 175],
          ["dinner", "Twaróg ze skyrem", "1 porcja · 200 g", 233],
        ]);
      }),
    );

    it.effect("keeps logged Food Entries as they were when the Recipe changes or goes", () =>
      Effect.gen(function* () {
        const handler = yield* serve;
        const recipe = yield* createRecipe("session=alice", twarogWithSkyr("Skyr z twarogiem"));

        yield* logFood("session=alice", [
          {
            id: entryId(10),
            food: recipeReference(recipe),
            amount: 200,
            serving: { name: "Porcja", count: 1 },
            eatenAt: "2026-11-11T19:00:00+01:00",
          },
        ]);

        const updated = yield* json(
          Recipe,
          yield* send(
            handler,
            write("session=alice", "PUT", `/recipes/${recipe.id}`, {
              ...twarogWithSkyr("Skyr z twarogiem"),
              cookedWeight: 699,
              servingCount: 1,
            }),
          ),
        );

        yield* logFood("session=alice", [
          {
            id: entryId(11),
            food: recipeReference(updated),
            amount: 200,
            eatenAt: "2026-11-11T21:00:00+01:00",
          },
        ]);

        const deleted = yield* send(handler, remove("session=alice", `/recipes/${recipe.id}`));
        const deletedAgain = yield* send(handler, remove("session=alice", `/recipes/${recipe.id}`));
        const left = yield* json(Recipes, yield* send(handler, get("session=alice", "/recipes")));

        assert.strictEqual(updated.nutritionValues.calories, 100);
        assert.strictEqual(deleted.status, 204);
        assert.strictEqual((yield* json(ErrorTag, deletedAgain))._tag, "RecipeNotFoundError");
        assert.isFalse(left.recipes.some(({ id }) => id === recipe.id));
        assert.deepStrictEqual(entriesOf(yield* foodDay("session=alice", "2026-11-11")), [
          ["dinner", "Skyr z twarogiem", "1 porcja · 200 g", 233],
          ["dinner", "Skyr z twarogiem", "200 g", 200],
        ]);
      }),
    );

    it.effect("saves a Meal as a Recipe of one Serving of the Meal's whole weight", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        yield* logFood("session=bob", [
          {
            id: entryId(20),
            food: catalog(TWAROG),
            amount: 250,
            serving: { name: "Opakowanie", count: 1.25 },
            eatenAt: "2026-11-12T13:00:00+01:00",
          },
          {
            id: entryId(21),
            food: catalog(SKYR),
            amount: 150,
            eatenAt: "2026-11-12T13:05:00+01:00",
          },
          {
            id: entryId(22),
            food: catalog(SKYR),
            amount: 100,
            eatenAt: "2026-11-12T19:00:00+01:00",
          },
        ]);

        const response = yield* send(
          handler,
          write("session=bob", "POST", "/recipes/from-meal", {
            day: "2026-11-12",
            meal: "lunch",
            name: "Obiad z twarogiem",
          }),
        );

        const recipe = yield* json(Recipe, response);

        const missing = yield* send(
          handler,
          write("session=bob", "POST", "/recipes/from-meal", {
            day: "2026-11-12",
            meal: "breakfast",
            name: "Śniadanie",
          }),
        );

        assert.strictEqual(response.status, 201);
        assert.deepStrictEqual(
          recipe.ingredients.map(({ food, name, amount, serving }) => [
            food,
            `${name} ${amount} ${serving?.count ?? "-"}`,
          ]),
          [
            [catalog(TWAROG), "Twaróg półtłusty 250 1.25"],
            [catalog(SKYR), "Skyr naturalny 150 -"],
          ],
        );
        assert.deepStrictEqual([recipe.cookedWeight, recipe.servingCount], [400, 1]);
        assert.strictEqual(recipe.intake.calories, 483);
        assert.strictEqual(missing.status, 404);
        assert.strictEqual((yield* json(ErrorTag, missing))._tag, "MealNotFoundError");
      }),
    );

    it.effect("offers a Recipe in Food Search, Favourites and Recent Foods", () =>
      Effect.gen(function* () {
        const handler = yield* serve;
        const recipe = yield* createRecipe("session=bob", twarogWithSkyr("Kurczak z ryżem"));

        const searched = yield* json(
          FoodSearch,
          yield* send(handler, get("session=bob", "/products?query=kurczak")),
        );

        yield* send(
          handler,
          write("session=bob", "PUT", "/favourites", {
            food: recipeReference(recipe),
            favourite: true,
          }),
        );

        const favourites = yield* json(
          Favourites,
          yield* send(handler, get("session=bob", "/favourites")),
        );

        yield* logFood("session=bob", [
          {
            id: entryId(30),
            food: recipeReference(recipe),
            amount: 200,
            serving: { name: "Porcja", count: 1 },
          },
        ]);

        const recent = yield* json(
          RecentFoods,
          yield* send(handler, get("session=bob", "/recent-foods")),
        );

        const eatenBefore = yield* json(
          FoodSearch,
          yield* send(handler, get("session=bob", "/products?query=kurczak")),
        );

        yield* send(handler, remove("session=bob", `/recipes/${recipe.id}`));

        const favouritesAfter = yield* json(
          Favourites,
          yield* send(handler, get("session=bob", "/favourites")),
        );

        const tagsAndNames = (search: FoodSearch) =>
          search.sections.map((section) => [
            section._tag,
            FoodSearchSection.match(section, {
              RecipesSection: ({ recipes }) => recipes.map(({ name }) => name),
              PersonalProductsSection: ({ products }) => products.map(({ name }) => name),
              EatenBeforeSection: ({ foods }) => foods.map(({ food }) => food.name),
              CatalogSection: ({ products }) => products.map(({ name }) => name),
            }),
          ]);

        assert.deepStrictEqual(tagsAndNames(searched), [
          ["RecipesSection", ["Kurczak z ryżem"]],
          ["PersonalProductsSection", []],
          ["EatenBeforeSection", []],
          ["CatalogSection", []],
        ]);
        assert.deepStrictEqual(tagsAndNames(eatenBefore), [
          ["RecipesSection", []],
          ["PersonalProductsSection", []],
          ["EatenBeforeSection", ["Kurczak z ryżem"]],
          ["CatalogSection", []],
        ]);
        assert.deepStrictEqual(
          favourites.favourites.map((food) => [food._tag, food.name]),
          [["Recipe", "Kurczak z ryżem"]],
        );
        assert.deepStrictEqual(
          recent.foods
            .filter(({ food }) => Food.guards.Recipe(food))
            .map(({ food, amount, serving }) => `${food.name} ${amount} ${serving?.name}`),
          ["Kurczak z ryżem 200 Porcja"],
        );
        assert.deepStrictEqual(favouritesAfter.favourites, []);
      }),
    );

    it.effect("creates and lists a Recipe over MCP and refuses a Cooked Weight too light", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const created = yield* read(
          ToolResult(Recipe),
          yield* send(
            handler,
            callTool(BOB, "body_os.create_recipe", { ...twarogWithSkyr("Leczo"), servingCount: 2 }),
          ),
        );

        const listed = yield* read(
          ToolResult(Recipes),
          yield* send(handler, callTool(BOB, "body_os.list_recipes", {})),
        );

        const refused = yield* send(
          handler,
          write("session=bob", "POST", "/recipes", {
            ...twarogWithSkyr("Leczo"),
            cookedWeight: 50,
          }),
        );

        assert.strictEqual(created.result.structuredContent.servings[0]?.amount, 300);
        assert.isTrue(listed.result.structuredContent.recipes.some(({ name }) => name === "Leczo"));
        assert.strictEqual(refused.status, 422);
        assert.strictEqual((yield* json(ErrorTag, refused))._tag, "CookedWeightTooLowError");
      }),
    );
  });
});
