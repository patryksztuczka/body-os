import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "./authentication.ts";
import { User } from "./user.ts";

export const GetCurrentUser = defineContract("getCurrentUser", {
  title: "Get the current user",
  description:
    "Return the signed-in User this connection acts for: their id, name and email. Call this to check which account your other calls read and change.",
  input: Schema.Struct({}),
  output: User,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/" },
});

export const IdentityContracts = [GetCurrentUser] as const;

export class IdentityHttpApi extends toHttpApiGroup("identity", IdentityContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/current-user")
  .annotateMerge(OpenApi.annotations({ title: "Identity" })) {}

export const IdentityToolkit = toToolkit(IdentityContracts);
