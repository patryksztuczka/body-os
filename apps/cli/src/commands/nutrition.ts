import { CatalogImportService } from "@body-os/core/nutrition";
import { DatabaseUrl } from "@body-os/database";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";

import { NutritionCommands } from "../nutrition/nutrition.command.ts";
import { DatabaseLayer, databaseUrl } from "./db.ts";

const DatabaseUrlLayer = Layer.unwrap(
  Effect.gen(function* () {
    return DatabaseUrl.layer(yield* databaseUrl);
  }),
);

const CatalogImportLayer = CatalogImportService.layer.pipe(
  Layer.provide(CatalogImportRepository.layer),
  Layer.provide(DatabaseUrlLayer),
  Layer.provide(DatabaseLayer),
);

export const NutritionCommand = Command.make("nutrition").pipe(
  Command.withDescription(
    "Nutrition: load the Catalog from Open Food Facts or curated verified products",
  ),
  Command.withSubcommands([
    NutritionCommands.importOpenFoodFacts.pipe(Command.provide(CatalogImportLayer)),
    NutritionCommands.importVerified.pipe(Command.provide(CatalogImportLayer)),
  ]),
);
