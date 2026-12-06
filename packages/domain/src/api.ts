import { HttpApi, OpenApi } from "effect/http-api";

import { IdentityHttpApi } from "./identity/identity.contracts.ts";
import { SignInMethodsHttpApi } from "./identity/sign-in-methods.http-api.ts";
import { HealthHttpApi } from "./system/health.http-api.ts";
import { TrainingHttpApi } from "./training/training.contracts.ts";

export class Api extends HttpApi.make("body-os")
  .add(HealthHttpApi)
  .add(SignInMethodsHttpApi)
  .add(IdentityHttpApi)
  .add(TrainingHttpApi)
  .annotateMerge(OpenApi.annotations({ title: "body-os API" })) {}
