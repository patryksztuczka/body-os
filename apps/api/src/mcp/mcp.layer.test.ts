import { AccessTokenUserNotFoundError, Auth } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { BodyService } from "@body-os/core/body";
import { CheckInsService, DrinksService } from "@body-os/core/context";
import {
  DiagnosticsService,
  EnergyBalanceService,
  ExperimentsService,
  FoodDayGuidanceService,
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
import { TrainingService } from "@body-os/core/training";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { User, UserId } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { HttpRouter } from "effect/http";

import {
  callTool,
  JsonRpcError,
  listTools,
  ProgramResult,
  read,
  RESOURCE,
  ORIGIN,
  send,
  ToolError,
  ToolList,
  ToolResult,
} from "../testing/mcp.ts";
import { McpLayer } from "./mcp.layer.ts";

const ALICE = "Bearer alice-token";

const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

const AuthWithAccessTokens = Layer.mock(Auth)({
  mcpResourceServer: Option.some({
    resource: RESOURCE,
    accessTokenUserOf: (token: string) =>
      token === "alice-token"
        ? Effect.succeed(alice)
        : Effect.fail(new AccessTokenUserNotFoundError({ userId: UserId.make("user-gone") })),
  }),
});

const CheckInsServiceFake = Layer.mock(CheckInsService)({
  get: (_userId, day) => Effect.fail(new CheckInNotFoundError({ day })),
});

const AuthWithoutBaseUrl = Layer.mock(Auth)({ mcpResourceServer: Option.none() });

const serve = (auth: Layer.Layer<Auth>) =>
  Effect.gen(function* () {
    const { handler, dispose } = HttpRouter.toWebHandler(
      McpLayer.pipe(
        Layer.provide(Layer.mock(BodyService)({})),
        Layer.provide(CheckInsServiceFake),
        Layer.provide(Layer.mock(DrinksService)({})),
        Layer.provide(Layer.mock(TelemetryService)({})),
        Layer.provide(Layer.mock(TrainingService)({})),
        Layer.provide(Layer.mock(ProductsService)({})),
        Layer.provide(Layer.mock(FavouritesService)({})),
        Layer.provide(Layer.mock(FoodEntriesService)({})),
        Layer.provide(Layer.mock(FoodDaysService)({})),
        Layer.provide(Layer.mock(NutritionGoalsService)({})),
        Layer.provide(Layer.mock(RecipesService)({})),
        Layer.provide(Layer.mock(DiagnosticsService)({})),
        Layer.provide(Layer.mock(ExperimentsService)({})),
        Layer.provide(Layer.mock(EnergyBalanceService)({})),
        Layer.provide(Layer.mock(FoodDayGuidanceService)({})),
        Layer.provide(auth),
        Layer.provide(layerSubprocess().pipe(Layer.provide(NodeServices.layer))),
      ),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    return handler;
  });

describe("McpLayer with access tokens", () => {
  it.effect("refuses a request without an access token with an RFC 9728 challenge", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools());
      const body = yield* read(JsonRpcError, response);

      assert.strictEqual(response.status, 401);
      assert.strictEqual(
        response.headers.get("www-authenticate"),
        `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
      );
      assert.strictEqual(body.error.code, -32000);
    }),
  );

  it.effect("refuses an access token whose User is unknown", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools("Bearer stolen-token"));

      assert.strictEqual(response.status, 401);
      assert.include(response.headers.get("www-authenticate") ?? "", "resource_metadata=");
    }),
  );

  it.effect("refuses a scheme other than Bearer", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools("DPoP alice-token"));

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect(
    "lists the Identity, Body, Context, Telemetry, Training, Nutrition and Diagnostics tools and code mode",
    () =>
      Effect.gen(function* () {
        const handler = yield* serve(AuthWithAccessTokens);

        const { result } = yield* read(
          ToolList,
          yield* send(handler, listTools("Bearer alice-token")),
        );

        assert.deepStrictEqual(
          result.tools.map((tool) => tool.name),
          [
            "getCurrentUser",
            "setBodyProfile",
            "logBodyMeasurement",
            "logLabResults",
            "getBodyAndLabs",
            "replaceCircumferencesForDay",
            "deleteCircumference",
            "updateWeighIn",
            "deleteWeighIn",
            "body_os.log_daily_context",
            "body_os.get_check_in",
            "body_os.list_check_ins",
            "body_os.list_tags",
            "body_os.log_drink",
            "body_os.delete_drink",
            "body_os.get_drink_day",
            "body_os.set_water_goal",
            "body_os.sync_telemetry_now",
            "body_os.get_biomarker_series",
            "body_os.list_activities",
            "listExercises",
            "createExercise",
            "listTemplates",
            "createTemplate",
            "updateTemplate",
            "removeTemplate",
            "getPreviousPerformance",
            "getTemplatePreviousPerformance",
            "logStrengthSession",
            "getTrainingLoad",
            "updateExerciseMapping",
            "setExerciseFavourite",
            "listExerciseWatchAliases",
            "setExerciseWatchAlias",
            "removeExerciseWatchAlias",
            "listPlannedWorkouts",
            "createPlannedWorkout",
            "updatePlannedWorkout",
            "reschedulePlannedWorkout",
            "removePlannedWorkout",
            "applyRecoveryAdjustment",
            "getStrengthSession",
            "updateStrengthSession",
            "removeStrengthSession",
            "listWorkoutDrafts",
            "updateWorkoutDraft",
            "confirmWorkoutDraft",
            "getTrainingSyncSettings",
            "updateTrainingSyncSettings",
            "syncTrainingFromWatch",
            "pushWorkoutsToWatch",
            "body_os.search_products",
            "body_os.find_product_by_barcode",
            "body_os.create_personal_product",
            "body_os.update_personal_product",
            "body_os.delete_personal_product",
            "body_os.add_serving",
            "body_os.set_favourite",
            "body_os.list_favourites",
            "body_os.log_food",
            "body_os.update_food_entry",
            "body_os.delete_food_entry",
            "body_os.set_meal_time",
            "body_os.get_food_day",
            "body_os.list_food_days",
            "body_os.list_recent_foods",
            "body_os.close_food_day",
            "body_os.reopen_food_day",
            "body_os.set_nutrition_goal",
            "body_os.create_recipe",
            "body_os.update_recipe",
            "body_os.delete_recipe",
            "body_os.list_recipes",
            "body_os.create_recipe_from_meal",
            "body_os.get_daily_cockpit",
            "body_os.diagnose_period",
            "body_os.get_tag_correlations",
            "body_os.get_energy_balance",
            "body_os.get_food_day_guidance",
            "body_os.start_experiment",
            "body_os.list_experiments",
            "body_os.log_experiment_adherence",
            "body_os.get_experiment_report",
            "body_os.end_experiment",
            "search",
            "execute",
          ],
        );
      }),
  );

  it.effect("runs a tool for the Current User the access token names", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolResult(User),
        yield* send(handler, callTool(ALICE, "getCurrentUser", {})),
      );

      assert.isFalse(result.isError ?? false);
      assert.strictEqual(result.structuredContent.id, alice.id);
      assert.strictEqual(result.structuredContent.email, alice.email);
    }),
  );

  it.effect("runs a program as the Current User the access token names", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolResult(ProgramResult),
        yield* send(
          handler,
          callTool(ALICE, "execute", {
            code: "const user = await tools.getCurrentUser({}); return [user.name, user.email];",
          }),
        ),
      );

      assert.isFalse(result.isError ?? false);
      assert.deepStrictEqual(result.structuredContent.result, ["Alice", "alice@example.com"]);
      assert.deepStrictEqual(result.structuredContent.toolCalls, ["getCurrentUser"]);
    }),
  );

  it.effect("returns a failing program as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolError,
        yield* send(
          handler,
          callTool(ALICE, "execute", { code: 'throw new Error("no such tool");' }),
        ),
      );

      assert.include(result.content.map((part) => part.text).join(""), "no such tool");
    }),
  );

  it.effect("returns CheckInNotFoundError as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolError,
        yield* send(handler, callTool(ALICE, "body_os.get_check_in", { day: "2026-12-06" })),
      );

      const error = yield* Schema.decodeEffect(Schema.fromJsonString(CheckInNotFoundError))(
        result.content.map((part) => part.text).join(""),
      );

      assert.strictEqual(error.day, "2026-12-06");
    }),
  );
});

describe("McpLayer without AUTH_BASE_URL", () => {
  it.effect("answers 503", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithoutBaseUrl);

      const response = yield* send(handler, listTools("Bearer alice-token"));

      assert.strictEqual(response.status, 503);
    }),
  );
});
