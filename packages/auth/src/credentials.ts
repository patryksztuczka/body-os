import { CredentialId } from "@body-os/core/identity";
import type { PasswordCredential } from "@body-os/core/identity";
import { UserId } from "@body-os/domain/identity/user";
import { generateRandomString, hashPassword } from "better-auth/crypto";
import { Effect, Redacted } from "effect";

import { PasswordHashError, PasswordLengthError } from "./credentials.errors.ts";

export type { PasswordCredentialError } from "./credentials.errors.ts";

const ID_LENGTH = 32;

const PASSWORD_MIN_LENGTH = 8;

const PASSWORD_MAX_LENGTH = 128;

const betterAuthId = Effect.sync(() => generateRandomString(ID_LENGTH, "a-z", "A-Z", "0-9"));

export const newUserId = Effect.map(betterAuthId, (id) => UserId.make(id));

export const passwordCredential = Effect.fn("Credentials.passwordCredential")(function* (
  password: Redacted.Redacted<string>,
) {
  const plain = Redacted.value(password);

  if (plain.length < PASSWORD_MIN_LENGTH || plain.length > PASSWORD_MAX_LENGTH) {
    return yield* new PasswordLengthError({
      minLength: PASSWORD_MIN_LENGTH,
      maxLength: PASSWORD_MAX_LENGTH,
    });
  }

  const passwordHash = yield* Effect.tryPromise({
    try: () => hashPassword(plain),
    catch: (cause) => new PasswordHashError({ cause }),
  });

  return {
    id: CredentialId.make(yield* betterAuthId),
    passwordHash: Redacted.make(passwordHash),
  } satisfies PasswordCredential;
});
