import { CatalogImportStore } from "@body-os/core/nutrition";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import { FoodSearch, FoodSearchSection } from "@body-os/domain/nutrition/food-search";
import { Product } from "@body-os/domain/nutrition/product";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolError, ToolResult } from "../testing/mcp.ts";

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
              PersonalProductsSection: ({ count }) => [section._tag, count, []],
              CatalogSection: ({ count, products }) => [
                section._tag,
                count,
                products.map(({ name, attribution }) => [name, attribution]),
              ],
            }),
          ),
          [
            ["PersonalProductsSection", 0, []],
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

        assert.deepStrictEqual(
          plain.sections.flatMap(({ products }) => products.map(({ name }) => name)),
          ["Twaróg półtłusty"],
        );
        assert.deepStrictEqual(
          typo.sections.flatMap(({ products }) => products.map(({ name }) => name)),
          ["Twaróg półtłusty"],
        );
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

        assert.deepStrictEqual(
          searched.result.structuredContent.sections.flatMap(({ products }) =>
            products.map(({ name }) => name),
          ),
          ["Skyr naturalny", "Skyr waniliowy"],
        );
        assert.strictEqual(found.result.structuredContent.product.name, "Skyr naturalny");
        assert.include(
          missing.result.content.map(({ text }) => text).join(""),
          "ProductNotFoundError",
        );
      }),
    );
  });
});
