import { newUserId, passwordCredential } from "@body-os/auth/credentials";
import type { PasswordCredentialError } from "@body-os/auth/credentials";
import { UserStore } from "@body-os/core/identity";
import type {
  UserEmailTakenError,
  UserNotFoundError,
  UserStorageError,
} from "@body-os/core/identity";
import { Console, DateTime, Effect, Match, Schema } from "effect";
import { Command, Flag, Prompt } from "effect/cli";

import { UserCommandFailedError } from "./user.errors.ts";

type UserCommandError =
  | PasswordCredentialError
  | UserEmailTakenError
  | UserNotFoundError
  | UserStorageError;

const EmailAddress = Schema.String.check(Schema.isPattern(/^[^\s@]+@[^\s@]+$/));

const email = Flag.String("email").pipe(
  Flag.map((address) => address.trim().toLowerCase()),
  Flag.withSchema(EmailAddress),
  Flag.withDescription("Email the User signs in with"),
);

const password = Flag.Redacted("password").pipe(
  Flag.withFallbackPrompt(Prompt.Password({ message: "Password" })),
  Flag.withDescription("Password the User signs in with; asked for when left out"),
);

const explain = (error: UserCommandError): string =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      PasswordLengthError: ({ minLength, maxLength }) =>
        `The password must be ${minLength} to ${maxLength} characters long.`,
      PasswordHashError: () => "The password could not be hashed.",
      UserEmailTakenError: ({ email: address }) =>
        `A User with the email ${address} already exists. Run \`pnpm cli user set-password --email ${address}\` to change their password.`,
      UserNotFoundError: ({ email: address }) =>
        `No User has the email ${address}. Run \`pnpm cli user create --email ${address} --name <name>\` to add one.`,
      UserStorageError: ({ operation }) =>
        `Postgres failed during ${operation}. Check DATABASE_URL and that \`pnpm db:up\` is running.`,
    }),
  );

const explainFailures = Effect.catch((error: UserCommandError) => {
  const reason = explain(error);

  return Console.error(reason).pipe(
    Effect.andThen(Effect.fail(new UserCommandFailedError({ reason }))),
  );
});

const create = Command.make(
  "create",
  {
    email,
    name: Flag.String("name").pipe(
      Flag.withSchema(Schema.NonEmptyString),
      Flag.withDescription("Name the app shows for the User"),
    ),
    password,
  },
  Effect.fn("cli.user.create")(function* ({ email: address, name, password: secret }) {
    const users = yield* UserStore;

    const user = yield* Effect.gen(function* () {
      const credential = yield* passwordCredential(secret);

      return yield* users.signUp({
        id: yield* newUserId,
        name,
        email: address,
        credential,
        signedUpAt: yield* DateTime.now,
      });
    }).pipe(explainFailures);

    yield* Console.log(`Created User ${user.id} (${user.email}). They can sign in now.`);
  }),
).pipe(Command.withDescription("Add a User who signs in with this email and password"));

const setPassword = Command.make(
  "set-password",
  { email, password },
  Effect.fn("cli.user.setPassword")(function* ({ email: address, password: secret }) {
    const users = yield* UserStore;

    const user = yield* Effect.gen(function* () {
      const credential = yield* passwordCredential(secret);

      return yield* users.setPassword({
        email: address,
        credential,
        changedAt: yield* DateTime.now,
      });
    }).pipe(explainFailures);

    yield* Console.log(`Set a new password for ${user.email} (User ${user.id}).`);
  }),
).pipe(Command.withDescription("Replace the password of the User with this email"));

export const UserCommands = { create, setPassword };
