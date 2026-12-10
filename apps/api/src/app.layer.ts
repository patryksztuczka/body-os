import type { Database as AuthDatabase } from "@alchemy.run/better-auth/Database";
import { Auth, SocialSignIn } from "@body-os/auth";
import { BodyService } from "@body-os/core/body";
import { CheckInsService, DrinksService } from "@body-os/core/context";
import {
  AdherenceService,
  DiagnosticsService,
  EnergyBalanceService,
  ExperimentsService,
  FoodDayGuidanceService,
  utcDayFromDateTime,
} from "@body-os/core/diagnostics";
import {
  FavouritesService,
  FoodDaysService,
  FoodEntriesService,
  NutritionGoalsService,
  ProductsService,
  RecipesService,
} from "@body-os/core/nutrition";
import { TelemetryService } from "@body-os/core/telemetry";
import { TrainingService, WorkoutSyncProvider } from "@body-os/core/training";
import {
  BodyRepository,
  CatalogProductRepository,
  CheckInRepository,
  DayClosureRepository,
  DiagnosticsRepository,
  DrinkRepository,
  ExperimentRepository,
  FavouriteRepository,
  FoodEntryRepository,
  NutritionGoalRepository,
  PersonalProductRepository,
  ProviderConnectionRepository,
  RecipeRepository,
  ServingRepository,
  TelemetryDatabaseLayer,
  TelemetryRepository,
  TrainingRepository,
} from "@body-os/database";
import { GarminTelemetryProvider, GarminWorkoutSyncProvider } from "@body-os/garmin";
import { DateTime, Effect, Layer } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";
import type { SqlClient } from "effect/sql";

import { HttpLayer } from "./http/http.layer.ts";
import { McpLayer } from "./mcp/mcp.layer.ts";
import { runScheduledSync } from "./watch-sync.ts";

const NutritionLayer = Layer.mergeAll(
  FavouritesService.layer,
  FoodEntriesService.layer,
  FoodDaysService.layer,
  RecipesService.layer,
).pipe(
  Layer.provideMerge(NutritionGoalsService.layer),
  Layer.provideMerge(ProductsService.layer),
  Layer.provide(
    Layer.mergeAll(
      CatalogProductRepository.layer,
      PersonalProductRepository.layer,
      ServingRepository.layer,
      FavouriteRepository.layer,
      FoodEntryRepository.layer,
      DayClosureRepository.layer,
      NutritionGoalRepository.layer,
      RecipeRepository.layer,
    ),
  ),
);

const DiagnosticsLayer = DiagnosticsService.layer.pipe(
  Layer.provide(AdherenceService.layer),
  Layer.provide(DiagnosticsRepository.layer),
  Layer.provide(ExperimentRepository.layer),
  Layer.provide(CheckInsService.layer.pipe(Layer.provide(CheckInRepository.layer))),
  Layer.provide(BodyService.layer.pipe(Layer.provide(BodyRepository.layer))),
  Layer.provide(
    TrainingService.layer.pipe(
      Layer.provide(TrainingRepository.layer),
      Layer.provide(WorkoutSyncProvider.layerNotConfigured),
    ),
  ),
  Layer.provide(TelemetryRepository.layer),
  Layer.provide(NutritionLayer),
);

const TelemetryLayer = TelemetryService.layer.pipe(Layer.provide(TelemetryDatabaseLayer));

const GarminLayer = Layer.mergeAll(
  GarminTelemetryProvider.layerConfig,
  GarminWorkoutSyncProvider.layerConfig,
).pipe(Layer.provide(ProviderConnectionRepository.layer));

const ScheduledSyncLayer = Layer.mergeAll(
  TelemetryLayer,
  TrainingService.layer.pipe(
    Layer.provide(TrainingRepository.layer),
    Layer.provide(TelemetryRepository.layer),
  ),
).pipe(Layer.provide(GarminLayer));

export const AppLayer = Layer.mergeAll(HttpLayer, McpLayer).pipe(
  Layer.provide(DiagnosticsService.layer),
  Layer.provide(ExperimentsService.layer),
  Layer.provide(AdherenceService.layer),
  Layer.provide(EnergyBalanceService.layer),
  Layer.provide(FoodDayGuidanceService.layer),
  Layer.provide(DiagnosticsRepository.layer),
  Layer.provide(ExperimentRepository.layer),
  Layer.provide(BodyService.layer),
  Layer.provide(BodyRepository.layer),
  Layer.provide(CheckInsService.layer),
  Layer.provide(CheckInRepository.layer),
  Layer.provide(DrinksService.layer),
  Layer.provide(DrinkRepository.layer),
  Layer.provide(TelemetryLayer),
  Layer.provide(TrainingService.layer),
  Layer.provide(TrainingRepository.layer),
  Layer.provide(NutritionLayer),
  Layer.provide(TelemetryRepository.layer),
);

export const ScheduledTelemetrySync = <E, R>(sql: Layer.Layer<SqlClient.SqlClient, E, R>) =>
  runScheduledSync.pipe(
    Effect.tapCause((cause) => Effect.logError("Scheduled telemetry sync failed", cause)),
    Effect.provide(ScheduledSyncLayer.pipe(Layer.provide(sql))),
  );

const isAuthPath = (pathname: string) =>
  pathname === "/api/auth" ||
  pathname.startsWith("/api/auth/") ||
  pathname.startsWith("/.well-known/oauth-") ||
  pathname.startsWith("/.well-known/openid-configuration");

export const AuthLayer = <E, R>(database: Layer.Layer<AuthDatabase, E, R>) =>
  Auth.layer.pipe(Layer.provide(database), Layer.provide(SocialSignIn.layerConfig));

export const runNightlyDiagnostics = <E, R>(sql: Layer.Layer<SqlClient.SqlClient, E, R>) =>
  Effect.gen(function* () {
    const now = yield* DateTime.now;
    const diagnostics = yield* DiagnosticsService;

    return yield* diagnostics.runNightlyRecompute(utcDayFromDateTime(now));
  }).pipe(Effect.provide(DiagnosticsLayer.pipe(Layer.provide(sql))));

export const ApiHandler = <E, R>(sql: Layer.Layer<SqlClient.SqlClient, E, R>) =>
  Effect.gen(function* () {
    const auth = yield* Auth;

    const app = yield* HttpRouter.toHttpEffect(
      AppLayer.pipe(
        Layer.provide(GarminLayer),
        Layer.provide(sql),
        Layer.provide(SocialSignIn.layerConfig),
      ),
    );

    return {
      fetch: HttpMiddleware.logger(
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const { pathname } = new URL(request.url, "http://localhost");

          return isAuthPath(pathname) ? yield* auth.handle : yield* app;
        }),
      ),
    };
  });
