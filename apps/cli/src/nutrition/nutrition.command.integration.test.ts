import { CatalogImportService, CatalogStore } from "@body-os/core/nutrition";
import { CatalogProductRepository } from "@body-os/database";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { PgTestLayer } from "@body-os/database/testing";
import { UserId } from "@body-os/domain/identity/user";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Console, Effect, Layer, Option, Path } from "effect";
import { Command } from "effect/cli";

import { NutritionCommands } from "./nutrition.command.ts";

const FIXTURE = new URL("./fixtures/openfoodfacts-products.jsonl.gz", import.meta.url);

const VERIFIED_CSV = new URL("../../../../data/basic-products.csv", import.meta.url);

const anyone = UserId.make("user-without-personal-products");

const printed: Array<string> = [];

const ignore = () => undefined;

const capture = (...args: ReadonlyArray<unknown>) => {
  printed.push(args.join(" "));
};

const CapturedConsole = Layer.succeed(Console.Console, {
  assert: ignore,
  clear: ignore,
  count: ignore,
  countReset: ignore,
  debug: ignore,
  dir: ignore,
  dirxml: ignore,
  error: capture,
  group: ignore,
  groupCollapsed: ignore,
  groupEnd: ignore,
  info: ignore,
  log: capture,
  table: ignore,
  time: ignore,
  timeEnd: ignore,
  timeLog: ignore,
  trace: ignore,
  warn: ignore,
});

const printedLines = Effect.sync(() => printed.splice(0));

const cli = Command.runWith(
  Command.make("nutrition").pipe(
    Command.withSubcommands([
      NutritionCommands.importOpenFoodFacts,
      NutritionCommands.importVerified,
    ]),
  ),
  { version: "0.0.0" },
);

const CatalogOnPostgres = Layer.mergeAll(
  CatalogImportService.layer.pipe(Layer.provide(CatalogImportRepository.layer)),
  CatalogProductRepository.layer,
).pipe(Layer.provideMerge(PgTestLayer));

const importFixture = Effect.gen(function* () {
  const path = yield* Path.Path;

  yield* cli(["import-off", yield* path.fromFileUrl(FIXTURE)]);

  return (yield* printedLines).slice(2);
});

const importVerifiedCsv = Effect.gen(function* () {
  const path = yield* Path.Path;

  yield* cli(["import-verified", yield* path.fromFileUrl(VERIFIED_CSV)]);

  return (yield* printedLines).slice(2);
});

const SKIPPED =
  "Skipped: 26 (without Calories 25, without Macronutrients 1, without a name 0, invalid Barcode 0, unreadable 0)";

describe("nutrition import-off on Postgres", () => {
  layer(Layer.mergeAll(CatalogOnPostgres, CapturedConsole, NodeServices.layer))((it) => {
    it.effect(
      "loads the Polish products of a gzipped dump and changes nothing when run again",
      () =>
        Effect.gen(function* () {
          const first = yield* importFixture;
          const second = yield* importFixture;

          assert.deepStrictEqual(first, [
            "Not sold in Poland: 12",
            SKIPPED,
            "Catalog: 259 products, 259 added, 0 changed, 0 removed",
          ]);
          assert.deepStrictEqual(second, [
            "Not sold in Poland: 12",
            SKIPPED,
            "Catalog: 259 products, 0 added, 0 changed, 0 removed",
          ]);
        }),
    );

    it.effect("finds Polish skyr and twaróg and drops the skyr sold only in France", () =>
      Effect.gen(function* () {
        yield* importFixture;
        const catalog = yield* CatalogStore;

        const skyr = yield* catalog.search(anyone, ["skyr"], "prefix", 50);
        const twarog = yield* catalog.search(anyone, ["twarog"], "prefix", 50);
        const french = yield* catalog.findFirstByBarcode([Barcode.make("3033492056603")]);

        assert.strictEqual(skyr.count, 39);
        assert.isTrue(skyr.products.every(({ name }) => /skyr/iu.test(name)));
        assert.strictEqual(twarog.count, 39);
        assert.isTrue(Option.isNone(french));
        assert.isTrue(twarog.products.some(({ name }) => name.toLowerCase().includes("twaróg")));
      }),
    );

    it.effect("tells which file it cannot read and leaves the Catalog as it was", () =>
      Effect.gen(function* () {
        yield* importFixture;

        const error = yield* cli([
          "import-off",
          "/nonexistent/openfoodfacts-products.jsonl.gz",
        ]).pipe(Effect.flip);

        const lines = yield* printedLines;
        const catalog = yield* CatalogStore;

        assert.strictEqual(error._tag, "NutritionCommandFailedError");
        assert.isTrue(
          lines.some((line) =>
            line.startsWith("Cannot read /nonexistent/openfoodfacts-products.jsonl.gz"),
          ),
        );
        assert.strictEqual((yield* catalog.search(anyone, ["skyr"], "prefix", 1)).count, 39);
      }),
    );

    it.effect(
      "loads curated verified products, is idempotent on re-run and survives an Open Food Facts swap",
      () =>
        Effect.gen(function* () {
          const first = yield* importVerifiedCsv;
          const second = yield* importVerifiedCsv;

          assert.deepStrictEqual(first, [
            "Catalog (verified): 243 products, 243 added, 0 changed, 0 removed",
          ]);
          assert.deepStrictEqual(second, [
            "Catalog (verified): 243 products, 0 added, 0 changed, 0 removed",
          ]);

          yield* importFixture;

          const catalog = yield* CatalogStore;
          const chicken = yield* catalog.search(anyone, ["filet", "kurczaka"], "prefix", 5);

          assert.strictEqual(chicken.products[0]?.barcode, "piers-z-kurczaka-surowa");
          assert.strictEqual(chicken.products[0]?.name, "Pierś z kurczaka, surowa");
          assert.isTrue(chicken.products[0]?.verified);
          assert.strictEqual(chicken.products[0]?.attribution, "ANSES Ciqual 2025");
        }),
    );
  });
});
