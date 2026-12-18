import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient } from "@body-os/client-runtime/body";
import type { BodyClientApi } from "@body-os/client-runtime/body";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import type { CheckInsApi, DrinksApi } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import type { DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import { McpClientDirectory, SignInMethodsClient } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import { TelemetryClient } from "@body-os/client-runtime/telemetry";
import type { TelemetryClientApi } from "@body-os/client-runtime/telemetry";
import { TrainingClient } from "@body-os/client-runtime/training";
import type { TrainingClientApi } from "@body-os/client-runtime/training";
import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
} from "@body-os/domain/body/body-and-labs";
import { BUILT_IN_TAGS } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { DEFAULT_WATER_GOAL, DrinkDay } from "@body-os/domain/context/drink";
import { FoodDayGuidance } from "@body-os/domain/diagnostics/food-day-guidance";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { Day } from "@body-os/domain/telemetry/day";
import { MetricSeries } from "@body-os/domain/telemetry/telemetry";
import { TrainingLoad } from "@body-os/domain/training/training-load";
import { Effect, Layer, Option } from "effect";

import { cockpitFor, correlationReportOf } from "./diagnostics.ts";

const emptyBodyAndLabs = new BodyAndLabs({
  bodyProfile: Option.none(),
  weight: new WeightSummary({
    weightTrend: [],
    trendKg: Option.none(),
    weeklyChangeKg: Option.none(),
    supersededWeighIns: [],
  }),
  circumferences: new CircumferenceSummary({
    latest: [],
    history: [],
    whtr: Option.none(),
    usNavyEstimatePercent: Option.none(),
  }),
  labPanels: [],
});

export const noDiagnostics: Partial<DiagnosticsClientApi> = {
  getDailyCockpit: (day) => Effect.succeed(cockpitFor(day)),
  getTagCorrelations: Effect.succeed(correlationReportOf([])),
  listExperiments: Effect.succeed([]),
  getFoodDayGuidance: (day) =>
    Effect.succeed(new FoodDayGuidance({ day, mealCutoff: null, hint: null })),
};

const nothingTrained: Partial<TrainingClientApi> = {
  listExercises: () => Effect.succeed([]),
  listTemplates: Effect.succeed([]),
  listPlannedWorkouts: () => Effect.succeed([]),
  listWorkoutDrafts: Effect.succeed([]),
  listWatchAliases: Effect.succeed([]),
  getTrainingLoad: () =>
    Effect.succeed(
      new TrainingLoad({
        weekStart: Day.make("2026-11-30"),
        weekEnd: Day.make("2026-12-06"),
        weeklyVolume: [],
        recentSessions: [],
        e1rmProgression: [],
      }),
    ),
};

const nothingEaten: Partial<NutritionClientApi> = {
  getFoodDay: (day) => Effect.succeed(foodDayOf({ day, entries: [], goal: null, closedAt: null })),
  listFavourites: Effect.succeed([]),
};

export const noDrinks: Partial<DrinksApi> = {
  getDay: (day) => Effect.succeed(new DrinkDay({ day, drinks: [], waterGoal: DEFAULT_WATER_GOAL })),
};

export const noTelemetry: Partial<TelemetryClientApi> = {
  getBiomarkerSeries: (range) => Effect.succeed(new MetricSeries({ range, days: [] })),
  listActivities: () => Effect.succeed([]),
};

export const clientsWith = (
  checkIns: Partial<CheckInsApi>,
  diagnostics: Partial<DiagnosticsClientApi> = noDiagnostics,
  training: Partial<TrainingClientApi> = nothingTrained,
  nutrition: Partial<NutritionClientApi> = nothingEaten,
  drinks: Partial<DrinksApi> = noDrinks,
  telemetry: Partial<TelemetryClientApi> = noTelemetry,
  body: Partial<BodyClientApi> = { getBodyAndLabs: Effect.succeed(emptyBodyAndLabs) },
): ClientLayer =>
  Layer.mergeAll(
    Layer.mock(BodyClient, body),
    Layer.mock(CheckIns, checkIns),
    Layer.mock(Drinks, drinks),
    Layer.mock(DiagnosticsClient, diagnostics),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(TelemetryClient, telemetry),
    Layer.mock(TrainingClient, training),
    Layer.mock(NutritionClient, nutrition),
  );

export const noCheckIns: Partial<CheckInsApi> = {
  get: (day) => Effect.fail(new CheckInNotFoundError({ day })),
  listTags: Effect.succeed(BUILT_IN_TAGS),
};

export const nothingLogged: ClientLayer = clientsWith(noCheckIns);
