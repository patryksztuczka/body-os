import { UserEmailTakenError, UserNotFoundError, UserStore } from "@body-os/core/identity";
import type { PasswordChange, SignUp } from "@body-os/core/identity";
import { User, UserId } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Console, DateTime, Effect, Layer, Redacted } from "effect";
import { Command } from "effect/cli";
import { TestClock } from "effect/testing";

import { UserCommands } from "./user.command.ts";

const PASSWORD = "correct horse battery";

const signUps: Array<SignUp> = [];

const passwordChanges: Array<PasswordChange> = [];

const UserStoreFake = Layer.mock(UserStore)({
  signUp: (signUp) =>
    signUp.email === "taken@example.com"
      ? Effect.fail(new UserEmailTakenError({ email: signUp.email }))
      : Effect.sync(() => {
          signUps.push(signUp);

          return new User({ id: signUp.id, name: signUp.name, email: signUp.email });
        }),
  setPassword: (change) =>
    change.email === "nobody@example.com"
      ? Effect.fail(new UserNotFoundError({ email: change.email }))
      : Effect.sync(() => {
          passwordChanges.push(change);

          return new User({ id: UserId.make("user-owner"), name: "Owner", email: change.email });
        }),
});

const printed: Array<string> = [];

const ignore = () => undefined;

const capture = (...args: ReadonlyArray<unknown>) => {
  printed.push(args.join(" "));
};

const CapturedConsole = Layer.succeed(Console.Console, {
  assert: ignore,
  clear: ignore,
  count: ignore,
  countReset: ignore,
  debug: ignore,
  dir: ignore,
  dirxml: ignore,
  error: capture,
  group: ignore,
  groupCollapsed: ignore,
  groupEnd: ignore,
  info: ignore,
  log: capture,
  table: ignore,
  time: ignore,
  timeEnd: ignore,
  timeLog: ignore,
  trace: ignore,
  warn: ignore,
});

const printedLines = Effect.sync(() => printed.splice(0));

const cli = Command.runWith(
  Command.make("user").pipe(
    Command.withSubcommands([UserCommands.create, UserCommands.setPassword]),
  ),
  { version: "0.0.0" },
);

const now = DateTime.makeUnsafe("2026-12-06T21:30:00.000Z");

describe("user commands", () => {
  layer(Layer.mergeAll(UserStoreFake, CapturedConsole, NodeServices.layer))((it) => {
    it.effect("creates a User under the lowercased email with a hashed password", () =>
      Effect.gen(function* () {
        signUps.length = 0;
        yield* TestClock.setTime(now.epochMilliseconds);

        yield* cli([
          "create",
          "--email",
          " Owner@Example.com ",
          "--name",
          "Owner",
          "--password",
          PASSWORD,
        ]);

        const lines = yield* printedLines;
        const [signUp] = signUps;

        assert.strictEqual(signUp?.email, "owner@example.com");
        assert.strictEqual(signUp?.name, "Owner");
        assert.isTrue(DateTime.Equivalence(signUp?.signedUpAt ?? DateTime.makeUnsafe(0), now));
        assert.notInclude(
          Redacted.value(signUp?.credential.passwordHash ?? Redacted.make("")),
          PASSWORD,
        );
        assert.deepStrictEqual(lines, [
          `Created User ${signUp?.id ?? ""} (owner@example.com). They can sign in now.`,
        ]);
      }),
    );

    it.effect("tells how to change the password when the email already has a User", () =>
      Effect.gen(function* () {
        const error = yield* cli([
          "create",
          "--email",
          "taken@example.com",
          "--name",
          "Taken",
          "--password",
          PASSWORD,
        ]).pipe(Effect.flip);

        const lines = yield* printedLines;

        assert.strictEqual(error._tag, "UserCommandFailedError");
        assert.include(error.message, "A User with the email taken@example.com already exists");
        assert.include(error.message, "pnpm cli user set-password --email taken@example.com");
        assert.isFalse(lines.some((line) => line.includes(PASSWORD)));
      }),
    );

    it.effect("refuses a password shorter than 8 characters before touching the store", () =>
      Effect.gen(function* () {
        signUps.length = 0;

        const error = yield* cli([
          "create",
          "--email",
          "short@example.com",
          "--name",
          "Short",
          "--password",
          "short",
        ]).pipe(Effect.flip);

        yield* printedLines;

        assert.strictEqual(error._tag, "UserCommandFailedError");
        assert.include(error.message, "8 to 128 characters");
        assert.deepStrictEqual(signUps, []);
      }),
    );

    it.effect("sets a new hashed password for the User with the email", () =>
      Effect.gen(function* () {
        passwordChanges.length = 0;

        yield* cli(["set-password", "--email", "owner@example.com", "--password", PASSWORD]);

        const lines = yield* printedLines;
        const [change] = passwordChanges;

        assert.strictEqual(change?.email, "owner@example.com");
        assert.notInclude(
          Redacted.value(change?.credential.passwordHash ?? Redacted.make("")),
          PASSWORD,
        );
        assert.deepStrictEqual(lines, [
          "Set a new password for owner@example.com (User user-owner).",
        ]);
      }),
    );

    it.effect("tells how to add a User when no User has the email", () =>
      Effect.gen(function* () {
        const error = yield* cli([
          "set-password",
          "--email",
          "nobody@example.com",
          "--password",
          PASSWORD,
        ]).pipe(Effect.flip);

        yield* printedLines;

        assert.strictEqual(error._tag, "UserCommandFailedError");
        assert.include(error.message, "No User has the email nobody@example.com");
        assert.include(error.message, "pnpm cli user create --email nobody@example.com");
      }),
    );
  });
});
