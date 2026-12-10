import { Context, Effect, Layer, Ref, Result, Stream } from "effect";

import { CatalogImportStore } from "./catalog-import.store.ts";
import type { CatalogReplacement } from "./catalog-import.store.ts";
import { CatalogDumpEmptyError } from "./catalog.errors.ts";
import type { CatalogStorageError, VerifiedCatalogInvalidRowError } from "./catalog.errors.ts";
import { readOpenFoodFactsLine } from "./open-food-facts.ts";
import type { CatalogImportSkip } from "./open-food-facts.ts";
import { parseVerifiedCatalogCsv } from "./verified-catalog.ts";

export type CatalogImportSkips = { readonly [Reason in CatalogImportSkip]: number };

export interface CatalogImportReport extends CatalogReplacement {
  readonly read: number;
  readonly skipped: CatalogImportSkips;
}

const NO_SKIPS: CatalogImportSkips = {
  notSoldInPoland: 0,
  withoutCalories: 0,
  withoutMacronutrients: 0,
  withoutName: 0,
  invalidBarcode: 0,
  unreadable: 0,
};

export interface CatalogImportServiceApi {
  readonly importOpenFoodFacts: <E, R>(
    lines: Stream.Stream<string, E, R>,
  ) => Effect.Effect<CatalogImportReport, E | CatalogDumpEmptyError | CatalogStorageError, R>;
  readonly importVerifiedCatalog: (
    csvText: string,
  ) => Effect.Effect<
    CatalogReplacement,
    CatalogDumpEmptyError | VerifiedCatalogInvalidRowError | CatalogStorageError
  >;
}

export class CatalogImportService extends Context.Service<
  CatalogImportService,
  CatalogImportServiceApi
>()("body-os/core/nutrition/CatalogImportService", {
  make: Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    const importOpenFoodFacts = Effect.fn("CatalogImportService.importOpenFoodFacts")(function* <
      E,
      R,
    >(lines: Stream.Stream<string, E, R>) {
      const read = yield* Ref.make(0);
      const skipped = yield* Ref.make(NO_SKIPS);

      const products = lines.pipe(
        Stream.filter((line) => line.trim().length > 0),
        Stream.filterMapEffect((line) => {
          const product = readOpenFoodFactsLine(line);

          return Ref.update(read, (count) => count + 1).pipe(
            Effect.andThen(
              Result.isFailure(product)
                ? Ref.update(skipped, (skips) => ({
                    ...skips,
                    [product.failure]: skips[product.failure] + 1,
                  }))
                : Effect.void,
            ),
            Effect.as(product),
          );
        }),
      );

      const replacement = yield* store.replace(products);

      return {
        ...replacement,
        read: yield* Ref.get(read),
        skipped: yield* Ref.get(skipped),
      };
    });

    const importVerifiedCatalog = Effect.fn("CatalogImportService.importVerifiedCatalog")(
      function* (csvText: string) {
        const products = yield* Effect.fromResult(parseVerifiedCatalogCsv(csvText));

        if (products.length === 0) {
          return yield* new CatalogDumpEmptyError({});
        }

        return yield* store.replaceVerified(products);
      },
    );

    return { importOpenFoodFacts, importVerifiedCatalog };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
