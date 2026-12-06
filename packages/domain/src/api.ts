import { HttpApi, OpenApi } from "effect/http-api";

import { BodyHttpApi } from "./body/body.contracts.ts";
import { ContextHttpApi } from "./context/context.contracts.ts";
import { DiagnosticsHttpApi } from "./diagnostics/diagnostics.contracts.ts";
import { IdentityHttpApi } from "./identity/identity.contracts.ts";
import { SignInMethodsHttpApi } from "./identity/sign-in-methods.http-api.ts";
import { NutritionHttpApi } from "./nutrition/nutrition.contracts.ts";
import { HealthHttpApi } from "./system/health.http-api.ts";
import { TelemetryHttpApi } from "./telemetry/telemetry.contracts.ts";
import { TrainingHttpApi } from "./training/training.contracts.ts";

export class Api extends HttpApi.make("body-os")
  .add(HealthHttpApi)
  .add(SignInMethodsHttpApi)
  .add(IdentityHttpApi)
  .add(BodyHttpApi)
  .add(ContextHttpApi)
  .add(TelemetryHttpApi)
  .add(TrainingHttpApi)
  .add(NutritionHttpApi)
  .add(DiagnosticsHttpApi)
  .annotateMerge(OpenApi.annotations({ title: "body-os API" })) {}
