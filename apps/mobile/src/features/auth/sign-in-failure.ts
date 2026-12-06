import { Data } from "effect";

import type { authClient } from "./api/auth-client.ts";

type AuthError = {
  readonly code?: string | undefined;
  readonly message?: string | undefined;
  readonly statusText: string;
};

const INVALID_CREDENTIALS =
  "INVALID_EMAIL_OR_PASSWORD" satisfies keyof (typeof authClient)["$ERROR_CODES"];

export type SignInFailure = Data.TaggedEnum<{
  InvalidCredentials: {};
  SignInFailed: { readonly reason: string };
}>;

export const SignInFailure = Data.taggedEnum<SignInFailure>();

export const signInFailure = (error: AuthError): SignInFailure =>
  error.code === INVALID_CREDENTIALS
    ? SignInFailure.InvalidCredentials()
    : SignInFailure.SignInFailed({ reason: error.message ?? error.statusText });
