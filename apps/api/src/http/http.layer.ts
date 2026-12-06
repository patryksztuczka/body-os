import { HttpAuthenticationLayer } from "@body-os/auth";
import { toHttpApiHandlers } from "@body-os/capability";
import { Api } from "@body-os/domain/api";
import { Layer } from "effect";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

import { BodyCapabilities } from "../capabilities/body.capabilities.ts";
import { ContextCapabilities } from "../capabilities/context.capabilities.ts";
import { DiagnosticsCapabilities } from "../capabilities/diagnostics.capabilities.ts";
import { IdentityCapabilities } from "../capabilities/identity.capabilities.ts";
import { NutritionCapabilities } from "../capabilities/nutrition.capabilities.ts";
import { TelemetryCapabilities } from "../capabilities/telemetry.capabilities.ts";
import { TrainingCapabilities } from "../capabilities/training.capabilities.ts";
import { HealthHttpLayer } from "./health.http.ts";
import { SignInMethodsHttpLayer } from "./sign-in-methods.http.ts";

export const HttpLayer = Layer.mergeAll(
  HttpApiBuilder.layer(Api, { openapiPath: "/api/openapi.json" }).pipe(
    Layer.provide([
      HealthHttpLayer,
      SignInMethodsHttpLayer,
      toHttpApiHandlers(Api, "identity", IdentityCapabilities),
      toHttpApiHandlers(Api, "body", BodyCapabilities),
      toHttpApiHandlers(Api, "context", ContextCapabilities),
      toHttpApiHandlers(Api, "telemetry", TelemetryCapabilities),
      toHttpApiHandlers(Api, "training", TrainingCapabilities),
      toHttpApiHandlers(Api, "nutrition", NutritionCapabilities),
      toHttpApiHandlers(Api, "diagnostics", DiagnosticsCapabilities),
    ]),
    Layer.provide(HttpAuthenticationLayer),
  ),
  HttpApiScalar.layer(Api, { path: "/api/docs" }),
);
