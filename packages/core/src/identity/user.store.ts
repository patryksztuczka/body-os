import type { User, UserId } from "@body-os/domain/identity/user";
import { Context } from "effect";
import type { DateTime, Effect, Redacted } from "effect";

import type { CredentialId } from "./credential.ts";
import type { UserEmailTakenError, UserNotFoundError, UserStorageError } from "./user.errors.ts";

export interface PasswordCredential {
  readonly id: CredentialId;
  readonly passwordHash: Redacted.Redacted<string>;
}

export interface SignUp {
  readonly id: UserId;
  readonly name: string;
  readonly email: string;
  readonly credential: PasswordCredential;
  readonly signedUpAt: DateTime.Utc;
}

export interface PasswordChange {
  readonly email: string;
  readonly credential: PasswordCredential;
  readonly changedAt: DateTime.Utc;
}

export interface UserStoreApi {
  readonly signUp: (signUp: SignUp) => Effect.Effect<User, UserEmailTakenError | UserStorageError>;
  readonly setPassword: (
    change: PasswordChange,
  ) => Effect.Effect<User, UserNotFoundError | UserStorageError>;
}

export class UserStore extends Context.Service<UserStore, UserStoreApi>()(
  "body-os/core/identity/UserStore",
) {}
