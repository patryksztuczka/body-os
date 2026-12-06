import { CatalogImportStore } from "@body-os/core/nutrition";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { FoodSearch, FoodSearchSection } from "@body-os/domain/nutrition/food-search";
import { PersonalProduct, PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { Product, ProductReference } from "@body-os/domain/nutrition/product";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolError, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const serve = serveApp(TelemetryProviderUnused);

const ALICE = "Bearer alice-token";

const api = (cookie: SessionCookie | undefined, path: string) =>
  new Request(`http://localhost/api/nutrition${path}`, {
    headers: cookie === undefined ? {} : { cookie },
  });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const FoundProduct = Schema.Struct({ product: Product });

const Favourites = Schema.Struct({ favourites: Schema.Array(Product) });

const Inconsistent = Schema.Struct({ _tag: Schema.String, field: Schema.String });

const BarcodeTaken = Schema.Struct({ _tag: Schema.String, personalProductId: PersonalProductId });

const write = (cookie: SessionCookie, method: "POST" | "PUT", path: string, body: Json) =>
  new Request(`http://localhost/api/nutrition${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const remove = (cookie: SessionCookie, path: string) =>
  new Request(`http://localhost/api/nutrition${path}`, { method: "DELETE", headers: { cookie } });

const twarogValues = {
  calories: 133,
  protein: 18,
  carbohydrates: 3.5,
  fat: 4,
  sugars: 3.5,
  saturatedFat: 2.5,
  fibre: null,
  salt: null,
};

const correctedSkyrValues = {
  calories: 64,
  protein: 12,
  carbohydrates: 3.8,
  fat: 0,
  sugars: 3.8,
  saturatedFat: 0,
  fibre: null,
  salt: null,
};

const namesIn = (section: FoodSearchSection) =>
  FoodSearchSection.match(section, {
    RecipesSection: ({ recipes }) => recipes.map(({ name }) => name),
    PersonalProductsSection: ({ products }) => products.map(({ name }) => name),
    EatenBeforeSection: ({ foods }) => foods.map(({ food }) => food.name),
    CatalogSection: ({ products }) => products.map(({ name }) => name),
  });

const allNames = (search: FoodSearch) => search.sections.flatMap(namesIn);

const names = (search: FoodSearch) =>
  search.sections.map((section) => [section._tag, namesIn(section)]);

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const layerCatalog = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    yield* store.replace(
      Stream.fromIterable(
        [
          {
            barcode: "5900820000165",
            name: "Twaróg półtłusty",
            brand: "Piątnica",
            uniqueScans: 41,
          },
          { barcode: "5900820021474", name: "Skyr naturalny", brand: "Piątnica", uniqueScans: 87 },
          { barcode: "5900820021481", name: "Skyr waniliowy", brand: "Piątnica", uniqueScans: 50 },
          { barcode: "0012345678905", name: "Peanut butter", brand: "Sun", calories: 588 },
        ].map(catalogProductRecord),
      ),
    );
  }),
).pipe(Layer.provide(CatalogImportRepository.layer), Layer.provideMerge(layerSeededPostgres));

describe("Nutrition capabilities on Postgres", () => {
  layer(layerCatalog)((it) => {
    it.effect("searches the Catalog over HttpApi, most popular first, with the attribution", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const response = yield* send(handler, api("session=alice", "/products?query=sky&limit=1"));
        const search = yield* json(FoodSearch, response);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(search.query, "sky");
        assert.deepStrictEqual(
          search.sections.map((section) =>
            FoodSearchSection.match(section, {
              RecipesSection: ({ count }) => [section._tag, count, []],
              PersonalProductsSection: ({ count }) => [section._tag, count, []],
              EatenBeforeSection: ({ count }) => [section._tag, count, []],
              CatalogSection: ({ count, products }) => [
                section._tag,
                count,
                products.map(({ name, attribution }) => [name, attribution]),
              ],
            }),
          ),
          [
            ["RecipesSection", 0, []],
            ["PersonalProductsSection", 0, []],
            ["EatenBeforeSection", 0, []],
            ["CatalogSection", 2, [["Skyr naturalny", "Open Food Facts"]]],
          ],
        );
      }),
    );

    it.effect("finds a product without diacritics and despite a typo", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const plain = yield* json(
          FoodSearch,
          yield* send(handler, api("session=bob", "/products?query=twarog")),
        );

        const typo = yield* json(
          FoodSearch,
          yield* send(handler, api("session=bob", "/products?query=twarg%20piatnca")),
        );

        assert.deepStrictEqual(allNames(plain), ["Twaróg półtłusty"]);
        assert.deepStrictEqual(allNames(typo), ["Twaróg półtłusty"]);
      }),
    );

    it.effect("refuses a search without a session and a limit above the maximum", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const anonymous = yield* send(handler, api(undefined, "/products?query=skyr"));
        const tooMany = yield* send(handler, api("session=alice", "/products?query=skyr&limit=51"));

        assert.strictEqual(anonymous.status, 401);
        assert.strictEqual(tooMany.status, 400);
      }),
    );

    it.effect("finds a product by a UPC-A barcode and answers 404 for an unknown one", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const found = yield* json(
          FoundProduct,
          yield* send(handler, api("session=alice", "/products/012345678905")),
        );

        const missing = yield* send(handler, api("session=alice", "/products/5900000000000"));

        assert.strictEqual(found.product.barcode, "0012345678905");
        assert.strictEqual(found.product.nutritionValues.calories, 588);
        assert.strictEqual(missing.status, 404);
        assert.strictEqual((yield* json(ErrorTag, missing))._tag, "ProductNotFoundError");
      }),
    );

    it.effect("searches and finds products by barcode through MCP", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const searched = yield* read(
          ToolResult(FoodSearch),
          yield* send(handler, callTool(ALICE, "body_os.search_products", { query: "skyr" })),
        );

        const found = yield* read(
          ToolResult(FoundProduct),
          yield* send(
            handler,
            callTool(ALICE, "body_os.find_product_by_barcode", { barcode: "5900820021474" }),
          ),
        );

        const missing = yield* read(
          ToolError,
          yield* send(
            handler,
            callTool(ALICE, "body_os.find_product_by_barcode", { barcode: "5900000000000" }),
          ),
        );

        assert.deepStrictEqual(allNames(searched.result.structuredContent), [
          "Skyr naturalny",
          "Skyr waniliowy",
        ]);
        assert.strictEqual(found.result.structuredContent.product.name, "Skyr naturalny");
        assert.include(
          missing.result.content.map(({ text }) => text).join(""),
          "ProductNotFoundError",
        );
      }),
    );

    it.effect("adds a Personal Product over HttpApi that only its User finds", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const created = yield* send(
          handler,
          write("session=alice", "POST", "/personal-products", {
            name: "Twaróg domowy",
            brand: "Mama",
            nutritionBasis: "g",
            nutritionValues: twarogValues,
            servings: [{ name: "Opakowanie", amount: 200 }],
          }),
        );

        const product = yield* json(PersonalProduct, created);

        const alices = yield* json(
          FoodSearch,
          yield* send(handler, api("session=alice", "/products?query=twarog")),
        );

        const bobs = yield* json(
          FoodSearch,
          yield* send(handler, api("session=bob", "/products?query=twarog")),
        );

        assert.strictEqual(created.status, 201);
        assert.deepStrictEqual(
          product.servings.map(({ name, amount }) => [name, amount]),
          [["Opakowanie", 200]],
        );
        assert.deepStrictEqual(names(alices), [
          ["RecipesSection", []],
          ["PersonalProductsSection", ["Twaróg domowy"]],
          ["EatenBeforeSection", []],
          ["CatalogSection", ["Twaróg półtłusty"]],
        ]);
        assert.deepStrictEqual(names(bobs), [
          ["RecipesSection", []],
          ["PersonalProductsSection", []],
          ["EatenBeforeSection", []],
          ["CatalogSection", ["Twaróg półtłusty"]],
        ]);
      }),
    );

    it.effect("refuses Nutrition Values read in kJ and an anonymous caller", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const product = {
          name: "Twaróg z etykiety",
          nutritionBasis: "g",
          nutritionValues: { ...twarogValues, calories: 556 },
        };

        const inconsistent = yield* send(
          handler,
          write("session=alice", "POST", "/personal-products", product),
        );

        const anonymous = yield* send(
          handler,
          new Request("http://localhost/api/nutrition/personal-products", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(product),
          }),
        );

        assert.strictEqual(inconsistent.status, 422);
        const refusal = yield* json(Inconsistent, inconsistent);

        assert.deepStrictEqual(
          [refusal._tag, refusal.field],
          ["NutritionValuesInconsistentError", "calories"],
        );
        assert.strictEqual(anonymous.status, 401);
      }),
    );

    it.effect(
      "corrects a Catalog Product over HttpApi: its Barcode, search and Favourite lead to the Personal Product",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          const skyr = ProductReference.cases.CatalogProduct.make({
            barcode: Barcode.make("5900820021474"),
          });

          yield* send(
            handler,
            write("session=bob", "PUT", "/favourites", { food: skyr, favourite: true }),
          );

          const withSpoon = yield* json(
            FoundProduct,
            yield* send(
              handler,
              write("session=bob", "POST", "/servings", {
                product: skyr,
                name: "Łyżka",
                amount: 15,
              }),
            ),
          );

          const corrected = yield* json(
            PersonalProduct,
            yield* send(
              handler,
              write("session=bob", "POST", "/personal-products", {
                name: "Skyr naturalny",
                brand: "Piątnica",
                barcode: "5900820021474",
                nutritionBasis: "g",
                nutritionValues: correctedSkyrValues,
                servings: withSpoon.product.servings.map(({ name, amount }) => ({ name, amount })),
              }),
            ),
          );

          const again = yield* send(
            handler,
            write("session=bob", "POST", "/personal-products", {
              name: "Skyr",
              barcode: "5900820021474",
              nutritionBasis: "g",
              nutritionValues: correctedSkyrValues,
            }),
          );

          const scanned = yield* json(
            FoundProduct,
            yield* send(handler, api("session=bob", "/products/5900820021474")),
          );

          const searched = yield* json(
            FoodSearch,
            yield* send(handler, api("session=bob", "/products?query=skyr")),
          );

          const favourites = yield* json(
            Favourites,
            yield* send(handler, api("session=bob", "/favourites")),
          );

          const alicesScan = yield* json(
            FoundProduct,
            yield* send(handler, api("session=alice", "/products/5900820021474")),
          );

          assert.deepStrictEqual(
            withSpoon.product.servings.map(({ name }) => name),
            ["Opakowanie", "Łyżka"],
          );
          assert.strictEqual(again.status, 409);
          const taken = yield* json(BarcodeTaken, again);

          assert.deepStrictEqual(
            [taken._tag, taken.personalProductId],
            ["BarcodeTakenError", corrected.id],
          );
          assert.deepStrictEqual(
            [scanned.product._tag, scanned.product.nutritionValues.calories],
            ["PersonalProduct", 64],
          );
          assert.deepStrictEqual(names(searched), [
            ["RecipesSection", []],
            ["PersonalProductsSection", ["Skyr naturalny"]],
            ["EatenBeforeSection", []],
            ["CatalogSection", ["Skyr waniliowy"]],
          ]);
          assert.deepStrictEqual(
            favourites.favourites.map(({ _tag, name }) => [_tag, name]),
            [["PersonalProduct", "Skyr naturalny"]],
          );
          assert.strictEqual(alicesScan.product._tag, "CatalogProduct");
        }),
    );

    it.effect(
      "updates and deletes a Personal Product over HttpApi, and the Catalog Product returns",
      () =>
        Effect.gen(function* () {
          const handler = yield* serve;

          const [corrected] = (yield* json(
            FoodSearch,
            yield* send(handler, api("session=bob", "/products?query=skyr%20naturalny")),
          )).sections.flatMap(
            FoodSearchSection.match({
              RecipesSection: () => [],
              PersonalProductsSection: ({ products }) => products,
              EatenBeforeSection: () => [],
              CatalogSection: () => [],
            }),
          );

          const id = corrected?.id ?? "";

          const updated = yield* json(
            PersonalProduct,
            yield* send(
              handler,
              write("session=bob", "PUT", `/personal-products/${id}`, {
                name: "Skyr naturalny 0%",
                barcode: "5900820021474",
                nutritionBasis: "g",
                nutritionValues: { ...correctedSkyrValues, calories: 62 },
              }),
            ),
          );

          const othersUpdate = yield* send(
            handler,
            write("session=alice", "PUT", `/personal-products/${id}`, {
              name: "Cudzy skyr",
              nutritionBasis: "g",
              nutritionValues: correctedSkyrValues,
            }),
          );

          const deleted = yield* send(handler, remove("session=bob", `/personal-products/${id}`));

          const deletedAgain = yield* send(
            handler,
            remove("session=bob", `/personal-products/${id}`),
          );

          const scanned = yield* json(
            FoundProduct,
            yield* send(handler, api("session=bob", "/products/5900820021474")),
          );

          const favourites = yield* json(
            Favourites,
            yield* send(handler, api("session=bob", "/favourites")),
          );

          assert.deepStrictEqual(
            [
              updated.name,
              updated.nutritionValues.calories,
              updated.servings.map(({ name }) => name),
            ],
            ["Skyr naturalny 0%", 62, ["Opakowanie", "Łyżka"]],
          );
          assert.strictEqual(othersUpdate.status, 404);
          assert.strictEqual(deleted.status, 204);
          assert.strictEqual(deletedAgain.status, 404);
          assert.deepStrictEqual(
            [scanned.product._tag, scanned.product.servings.map(({ name }) => name)],
            ["CatalogProduct", ["Opakowanie", "Łyżka"]],
          );
          assert.deepStrictEqual(favourites.favourites, []);
        }),
    );

    it.effect("adds a product, its Servings and a Favourite through MCP, then deletes it", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const created = yield* read(
          ToolResult(PersonalProduct),
          yield* send(
            handler,
            callTool(ALICE, "body_os.create_personal_product", {
              name: "Owsianka z jabłkiem",
              nutritionBasis: "g",
              nutritionValues: {
                calories: 112,
                protein: 3.5,
                carbohydrates: 19,
                fat: 2,
                sugars: 6,
                saturatedFat: 0.4,
                fibre: 2.5,
                salt: 0.05,
              },
            }),
          ),
        );

        const reference = ProductReference.cases.PersonalProduct.make({
          id: created.result.structuredContent.id,
        });

        const served = yield* read(
          ToolResult(FoundProduct),
          yield* send(
            handler,
            callTool(ALICE, "body_os.add_serving", {
              product: reference,
              name: "Miska",
              amount: 250,
            }),
          ),
        );

        yield* send(
          handler,
          callTool(ALICE, "body_os.set_favourite", { food: reference, favourite: true }),
        );
        yield* send(
          handler,
          callTool(ALICE, "body_os.set_favourite", {
            food: ProductReference.cases.CatalogProduct.make({
              barcode: Barcode.make("0012345678905"),
            }),
            favourite: true,
          }),
        );

        const starred = yield* read(
          ToolResult(Favourites),
          yield* send(handler, callTool(ALICE, "body_os.list_favourites", {})),
        );

        const inconsistent = yield* read(
          ToolError,
          yield* send(
            handler,
            callTool(ALICE, "body_os.update_personal_product", {
              id: reference.id,
              name: "Owsianka z jabłkiem",
              nutritionBasis: "g",
              nutritionValues: {
                calories: 112,
                protein: 60,
                carbohydrates: 40,
                fat: 10,
                sugars: null,
                saturatedFat: null,
                fibre: null,
                salt: null,
              },
            }),
          ),
        );

        yield* send(
          handler,
          callTool(ALICE, "body_os.delete_personal_product", { id: reference.id }),
        );

        const afterDelete = yield* read(
          ToolResult(Favourites),
          yield* send(handler, callTool(ALICE, "body_os.list_favourites", {})),
        );

        assert.deepStrictEqual(
          served.result.structuredContent.product.servings.map(({ name, amount }) => [
            name,
            amount,
          ]),
          [["Miska", 250]],
        );
        assert.deepStrictEqual(
          starred.result.structuredContent.favourites.map(({ name }) => name),
          ["Peanut butter", "Owsianka z jabłkiem"],
        );
        assert.include(
          inconsistent.result.content.map(({ text }) => text).join(""),
          "NutritionValuesInconsistentError",
        );
        assert.deepStrictEqual(
          afterDelete.result.structuredContent.favourites.map(({ name }) => name),
          ["Peanut butter"],
        );
      }),
    );
  });
});
