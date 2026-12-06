import { CatalogImportService } from "@body-os/core/nutrition";
import type {
  CatalogDumpEmptyError,
  CatalogImportReport,
  CatalogStorageError,
} from "@body-os/core/nutrition";
import { Console, Duration, Effect, Match, Predicate } from "effect";
import { Argument, Command } from "effect/cli";

import { NutritionCommandFailedError } from "./nutrition.errors.ts";
import type { OpenFoodFactsDumpUnreadableError } from "./nutrition.errors.ts";
import { openFoodFactsDumpLines } from "./open-food-facts-dump.ts";

type ImportError = CatalogDumpEmptyError | CatalogStorageError | OpenFoodFactsDumpUnreadableError;

export const formatImportReport = (
  path: string,
  report: CatalogImportReport,
  took: Duration.Duration,
): ReadonlyArray<string> => {
  const { skipped } = report;

  const skippedTotal =
    skipped.withoutCalories +
    skipped.withoutMacronutrients +
    skipped.withoutName +
    skipped.invalidBarcode +
    skipped.unreadable;

  return [
    `Read ${report.read} products from ${path} in ${Duration.toSeconds(took).toFixed(1)} s`,
    `Not sold in Poland: ${skipped.notSoldInPoland}`,
    `Skipped: ${skippedTotal} (without Calories ${skipped.withoutCalories}, without Macronutrients ${skipped.withoutMacronutrients}, without a name ${skipped.withoutName}, invalid Barcode ${skipped.invalidBarcode}, unreadable ${skipped.unreadable})`,
    `Catalog: ${report.loaded} products, ${report.added} added, ${report.changed} changed, ${report.removed} removed`,
  ];
};

const reasonOf = (cause: unknown) =>
  Predicate.hasProperty(cause, "message") && Predicate.isString(cause.message)
    ? `: ${cause.message}`
    : "";

const explain = (path: string, error: ImportError): string =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      OpenFoodFactsDumpUnreadableError: ({ cause }) =>
        `Cannot read ${path}${reasonOf(cause)}. Give the path of an Open Food Facts JSONL dump, gzipped (.jsonl.gz) or not.`,
      CatalogDumpEmptyError: (empty) => empty.message,
      CatalogStorageError: ({ operation, cause }) =>
        `Postgres failed during ${operation}${reasonOf(cause)}. The Catalog was left as it was. Check DATABASE_URL and that \`pnpm db:up\` is running.`,
    }),
  );

const importOpenFoodFacts = Command.make(
  "import-off",
  {
    path: Argument.String("path").pipe(
      Argument.withDescription(
        "Path of the Open Food Facts JSONL dump (openfoodfacts-products.jsonl.gz)",
      ),
    ),
  },
  Effect.fn("cli.nutrition.importOff")(function* ({ path }) {
    const catalogImport = yield* CatalogImportService;

    yield* Console.log(`Importing products sold in Poland from ${path}`);

    const [took, report] = yield* catalogImport
      .importOpenFoodFacts(openFoodFactsDumpLines(path))
      .pipe(
        Effect.timed,
        Effect.catch((error: ImportError) => {
          const reason = explain(path, error);

          return Console.error(reason).pipe(
            Effect.andThen(Effect.fail(new NutritionCommandFailedError({ reason }))),
          );
        }),
      );

    yield* Effect.forEach(formatImportReport(path, report, took), (line) => Console.log(line));
  }),
).pipe(
  Command.withDescription(
    "Load the products sold in Poland from an Open Food Facts dump into the Catalog, replacing it in one transaction",
  ),
);

export const NutritionCommands = { importOpenFoodFacts };
