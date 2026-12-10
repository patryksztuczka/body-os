import { CatalogImportService } from "@body-os/core/nutrition";
import type {
  CatalogDumpEmptyError,
  CatalogImportReport,
  CatalogReplacement,
  CatalogStorageError,
  VerifiedCatalogInvalidRowError,
} from "@body-os/core/nutrition";
import { Console, Duration, Effect, FileSystem, Match, Option, Path, Predicate } from "effect";
import { Argument, Command } from "effect/cli";

import { NutritionCommandFailedError, VerifiedCatalogUnreadableError } from "./nutrition.errors.ts";
import type { OpenFoodFactsDumpUnreadableError } from "./nutrition.errors.ts";
import { openFoodFactsDumpLines } from "./open-food-facts-dump.ts";

export const DEFAULT_VERIFIED_CATALOG_PATH = "data/basic-products.csv";

const DEFAULT_VERIFIED_CATALOG_URL = new URL(
  `../../../../${DEFAULT_VERIFIED_CATALOG_PATH}`,
  import.meta.url,
);

type ImportError = CatalogDumpEmptyError | CatalogStorageError | OpenFoodFactsDumpUnreadableError;

type VerifiedImportError =
  | CatalogDumpEmptyError
  | CatalogStorageError
  | VerifiedCatalogInvalidRowError
  | VerifiedCatalogUnreadableError;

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

export const formatVerifiedImportReport = (
  path: string,
  replacement: CatalogReplacement,
  took: Duration.Duration,
): ReadonlyArray<string> => [
  `Loaded ${path} in ${Duration.toSeconds(took).toFixed(1)} s`,
  `Catalog (verified): ${replacement.loaded} products, ${replacement.added} added, ${replacement.changed} changed, ${replacement.removed} removed`,
];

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

const explainVerified = (path: string, error: VerifiedImportError): string =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      VerifiedCatalogUnreadableError: ({ cause }) =>
        `Cannot read ${path}${reasonOf(cause)}. Give the path of a curated verified products CSV file.`,
      VerifiedCatalogInvalidRowError: (invalid) => invalid.message,
      CatalogDumpEmptyError: () =>
        `${path} held no verified product to load, so the Catalog was left as it was.`,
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

const importVerified = Command.make(
  "import-verified",
  {
    path: Argument.String("path").pipe(
      Argument.optional,
      Argument.withDescription(
        `Path of the curated basic-products CSV file (default: ${DEFAULT_VERIFIED_CATALOG_PATH})`,
      ),
    ),
  },
  Effect.fn("cli.nutrition.importVerified")(function* ({ path: givenPath }) {
    const catalogImport = yield* CatalogImportService;
    const fs = yield* FileSystem.FileSystem;
    const pathService = yield* Path.Path;

    const resolvedPath = Option.isSome(givenPath)
      ? givenPath.value
      : yield* pathService.fromFileUrl(DEFAULT_VERIFIED_CATALOG_URL).pipe(
          Effect.mapError(
            (cause) =>
              new NutritionCommandFailedError({
                reason: `Cannot resolve ${DEFAULT_VERIFIED_CATALOG_PATH}${reasonOf(cause)}.`,
              }),
          ),
        );

    const displayPath = Option.getOrElse(givenPath, () => DEFAULT_VERIFIED_CATALOG_PATH);

    yield* Console.log(`Importing verified products from ${displayPath}`);

    const [took, replacement] = yield* fs.readFileString(resolvedPath).pipe(
      Effect.mapError((cause) => new VerifiedCatalogUnreadableError({ path: displayPath, cause })),
      Effect.flatMap((csvText) => catalogImport.importVerifiedCatalog(csvText)),
      Effect.timed,
      Effect.catch((error: VerifiedImportError) => {
        const reason = explainVerified(displayPath, error);

        return Console.error(reason).pipe(
          Effect.andThen(Effect.fail(new NutritionCommandFailedError({ reason }))),
        );
      }),
    );

    yield* Effect.forEach(formatVerifiedImportReport(displayPath, replacement, took), (line) =>
      Console.log(line),
    );
  }),
).pipe(
  Command.withDescription(
    "Load curated verified basic products from a CSV file into the Catalog in one transaction",
  ),
);

export const NutritionCommands = { importOpenFoodFacts, importVerified };
