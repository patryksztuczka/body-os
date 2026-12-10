import { CatalogImportStore } from "@body-os/core/nutrition";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { CatalogImportRepository } from "./catalog-import.repository.ts";
import { catalogProductRecord } from "./testing/catalog-products.ts";
import type { CatalogProductSeed } from "./testing/catalog-products.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const CatalogImportOnPostgres = CatalogImportRepository.layer.pipe(Layer.provideMerge(PgTestLayer));

const replaceWith = (seeds: ReadonlyArray<CatalogProductSeed>) =>
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    return yield* store.replace(Stream.fromIterable(seeds.map(catalogProductRecord)));
  });

const replaceVerifiedWith = (seeds: ReadonlyArray<CatalogProductSeed>) =>
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    return yield* store.replaceVerified(seeds.map(catalogProductRecord));
  });

const ProductRow = Schema.Struct({
  barcode: Schema.String,
  name: Schema.String,
  calories: Schema.Finite,
  verified: Schema.Boolean,
  searchText: Schema.String,
});

const catalogRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  return yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: ProductRow,
    execute: () => sql`
      select "barcode", "name", "calories", "verified", "searchText"
      from "catalogProducts" order by "barcode"
    `,
  })(undefined);
});

const IndexRow = Schema.Struct({ indexName: Schema.String, definition: Schema.String });

const catalogIndexes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  return yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: IndexRow,
    execute: () => sql`
      select "indexname" as "indexName", "indexdef" as "definition" from "pg_indexes"
      where "tablename" = 'catalogProducts' order by "indexname"
    `,
  })(undefined);
});

const twarog = { barcode: "5900820000165", name: "Twaróg półtłusty", brand: "Piątnica" };

const skyr = { barcode: "5900820021474", name: "Skyr naturalny", brand: "Piątnica" };

const kefir = { barcode: "5900512320359", name: "Kefir naturalny", brand: "Bakoma" };

const chicken: CatalogProductSeed = {
  barcode: "piers-z-kurczaka-surowa",
  name: "Pierś z kurczaka, surowa",
  calories: 110,
  verified: true,
  attribution: "ANSES Ciqual 2025",
  sourceId: "36017",
  aliases: "filet z kurczaka",
  servings: [new Serving({ name: ServingName.make("Filet"), amount: 200 })],
};

const apple: CatalogProductSeed = {
  barcode: "jablko",
  name: "Jabłko",
  calories: 54,
  verified: true,
  attribution: "ANSES Ciqual 2025",
  sourceId: "13039",
  aliases: "jabłka",
  servings: [new Serving({ name: ServingName.make("Średnia sztuka"), amount: 180 })],
};

const banana: CatalogProductSeed = {
  barcode: "banan",
  name: "Banan",
  calories: 88,
  verified: true,
  attribution: "ANSES Ciqual 2025",
  sourceId: "13005",
  aliases: "banany",
  servings: [new Serving({ name: ServingName.make("Średnia sztuka"), amount: 120 })],
};

describe("CatalogImportStore on Postgres", () => {
  layer(CatalogImportOnPostgres)((it) => {
    it.effect("swaps in a Catalog with the same indexes the migration creates", () =>
      Effect.gen(function* () {
        const migrated = yield* catalogIndexes;

        const replacement = yield* replaceWith([twarog, skyr]);

        assert.deepStrictEqual(replacement, { loaded: 2, added: 2, changed: 0, removed: 0 });
        assert.deepStrictEqual(yield* catalogIndexes, migrated);
        assert.deepStrictEqual(
          (yield* catalogRows).map(({ name, searchText }) => [name, searchText.trim()]),
          [
            ["Twaróg półtłusty", "twarog poltlusty piatnica"],
            ["Skyr naturalny", "skyr naturalny piatnica"],
          ],
        );
      }),
    );

    it.effect("loads the same products again without duplicates or changes", () =>
      Effect.gen(function* () {
        yield* replaceWith([twarog, skyr]);

        const replacement = yield* replaceWith([twarog, skyr]);

        assert.deepStrictEqual(replacement, { loaded: 2, added: 0, changed: 0, removed: 0 });
        assert.lengthOf(yield* catalogRows, 2);
      }),
    );

    it.effect(
      "counts the products it added, changed and removed, ignoring a change in popularity",
      () =>
        Effect.gen(function* () {
          yield* replaceWith([twarog, skyr]);

          const replacement = yield* replaceWith([
            { ...twarog, calories: 133 },
            { ...skyr, uniqueScans: 999 },
            kefir,
          ]);

          assert.deepStrictEqual(replacement, { loaded: 3, added: 1, changed: 1, removed: 0 });

          const shrunk = yield* replaceWith([kefir]);

          assert.deepStrictEqual(shrunk, { loaded: 1, added: 0, changed: 0, removed: 2 });
          assert.deepStrictEqual(
            (yield* catalogRows).map(({ barcode }) => barcode),
            [kefir.barcode],
          );
        }),
    );

    it.effect("keeps the last of two products with the same Barcode", () =>
      Effect.gen(function* () {
        const replacement = yield* replaceWith([
          { ...twarog, calories: 120 },
          kefir,
          { ...twarog, calories: 133 },
        ]);

        assert.strictEqual(replacement.loaded, 2);
        assert.deepStrictEqual(
          (yield* catalogRows).map(({ barcode, calories }) => [barcode, calories]),
          [
            [kefir.barcode, 100],
            [twarog.barcode, 133],
          ],
        );
      }),
    );

    it.effect("refuses an empty dump and a failing one, leaving the Catalog as it was", () =>
      Effect.gen(function* () {
        yield* replaceWith([twarog, skyr]);

        const store = yield* CatalogImportStore;

        const empty = yield* Effect.flip(replaceWith([]));

        const failing = yield* Effect.flip(
          store.replace(
            Stream.concat(
              Stream.make(catalogProductRecord(kefir)),
              Stream.fail("the dump broke off"),
            ),
          ),
        );

        assert.strictEqual(empty._tag, "CatalogDumpEmptyError");
        assert.strictEqual(failing, "the dump broke off");
        assert.deepStrictEqual(
          (yield* catalogRows).map(({ barcode }) => barcode),
          [twarog.barcode, skyr.barcode].toSorted(),
        );

        const again = yield* replaceWith([twarog, skyr]);

        assert.deepStrictEqual(again, { loaded: 2, added: 0, changed: 0, removed: 0 });
      }),
    );

    it.effect(
      "replaces verified products atomically while keeping Open Food Facts products untouched",
      () =>
        Effect.gen(function* () {
          yield* replaceWith([twarog, skyr]);

          const first = yield* replaceVerifiedWith([chicken, apple]);

          assert.deepStrictEqual(first, { loaded: 2, added: 2, changed: 0, removed: 0 });

          const same = yield* replaceVerifiedWith([chicken, apple]);

          assert.deepStrictEqual(same, { loaded: 2, added: 0, changed: 0, removed: 0 });

          const updated = yield* replaceVerifiedWith([{ ...chicken, calories: 112 }, banana]);

          assert.deepStrictEqual(updated, { loaded: 2, added: 1, changed: 1, removed: 1 });
          assert.deepStrictEqual(
            (yield* catalogRows).map(({ barcode, calories, verified }) => [
              barcode,
              calories,
              verified,
            ]),
            [
              [twarog.barcode, 100, false],
              [skyr.barcode, 100, false],
              [banana.barcode, 88, true],
              [chicken.barcode, 112, true],
            ],
          );

          const empty = yield* Effect.flip(replaceVerifiedWith([]));

          assert.strictEqual(empty._tag, "CatalogDumpEmptyError");
        }),
    );

    it.effect(
      "preserves verified products and reports OFF-only counts during an Open Food Facts swap",
      () =>
        Effect.gen(function* () {
          const migrated = yield* catalogIndexes;

          yield* replaceWith([twarog, skyr]);
          yield* replaceVerifiedWith([chicken, apple]);

          const offSwap = yield* replaceWith([skyr, kefir]);

          assert.deepStrictEqual(offSwap, { loaded: 2, added: 1, changed: 0, removed: 1 });
          assert.deepStrictEqual(yield* catalogIndexes, migrated);
          assert.deepStrictEqual(
            (yield* catalogRows).map(({ barcode, verified }) => [barcode, verified]),
            [
              [kefir.barcode, false],
              [skyr.barcode, false],
              [apple.barcode, true],
              [chicken.barcode, true],
            ],
          );
        }),
    );
  });
});
