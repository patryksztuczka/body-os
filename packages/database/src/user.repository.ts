import {
  CredentialId,
  UserEmailTakenError,
  UserNotFoundError,
  UserStorageError,
  UserStore,
} from "@body-os/core/identity";
import { User, UserId } from "@body-os/domain/identity/user";
import { Effect, Layer, Option, Redacted, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const CREDENTIAL_PROVIDER = "credential";

const UserRow = Schema.Struct({ id: UserId, name: Schema.String, email: Schema.String });

const SignUpRequest = Schema.Struct({
  id: UserId,
  name: Schema.String,
  email: Schema.String,
  credentialId: CredentialId,
  passwordHash: Schema.String,
  signedUpAt: Schema.DateTimeUtcFromDate,
});

const PasswordChangeRequest = Schema.Struct({
  email: Schema.String,
  credentialId: CredentialId,
  passwordHash: Schema.String,
  changedAt: Schema.DateTimeUtcFromDate,
});

const toUser = (row: typeof UserRow.Type) => new User(row);

const storageError = (operation: string) => (cause: unknown) =>
  new UserStorageError({ operation, cause });

export const UserRepository = {
  layer: Layer.effect(
    UserStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;

      const insertUser = SqlSchema.findOneOption({
        Request: SignUpRequest,
        Result: UserRow,
        execute: (request) => sql`
          with "signedUp" as (
            insert into "users" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
            values (
              ${request.id}, ${request.name}, ${request.email}, true,
              ${request.signedUpAt}, ${request.signedUpAt}
            )
            on conflict ("email") do nothing
            returning "id", "name", "email"
          ),
          "credential" as (
            insert into "accounts"
              ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
            select
              ${request.credentialId}, "id", ${CREDENTIAL_PROVIDER}, "id", ${request.passwordHash},
              ${request.signedUpAt}, ${request.signedUpAt}
            from "signedUp"
          )
          select "id", "name", "email" from "signedUp"
        `,
      });

      const replacePassword = SqlSchema.findOneOption({
        Request: PasswordChangeRequest,
        Result: UserRow,
        execute: (request) => sql`
          with "owner" as (
            select "id", "name", "email" from "users" where "email" = ${request.email}
          ),
          "replaced" as (
            update "accounts" set "password" = ${request.passwordHash}, "updatedAt" = ${request.changedAt}
            where "providerId" = ${CREDENTIAL_PROVIDER} and "userId" in (select "id" from "owner")
            returning "userId"
          ),
          "added" as (
            insert into "accounts"
              ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
            select
              ${request.credentialId}, "id", ${CREDENTIAL_PROVIDER}, "id", ${request.passwordHash},
              ${request.changedAt}, ${request.changedAt}
            from "owner"
            where not exists (select 1 from "replaced")
          )
          select "id", "name", "email" from "owner"
        `,
      });

      return UserStore.of({
        signUp: ({ id, name, email, credential, signedUpAt }) =>
          insertUser({
            id,
            name,
            email,
            credentialId: credential.id,
            passwordHash: Redacted.value(credential.passwordHash),
            signedUpAt,
          }).pipe(
            Effect.mapError(storageError("signUp")),
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.fail(new UserEmailTakenError({ email })),
                onSome: (row) => Effect.succeed(toUser(row)),
              }),
            ),
          ),
        setPassword: ({ email, credential, changedAt }) =>
          replacePassword({
            email,
            credentialId: credential.id,
            passwordHash: Redacted.value(credential.passwordHash),
            changedAt,
          }).pipe(
            Effect.mapError(storageError("setPassword")),
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.fail(new UserNotFoundError({ email })),
                onSome: (row) => Effect.succeed(toUser(row)),
              }),
            ),
          ),
      });
    }),
  ),
};
