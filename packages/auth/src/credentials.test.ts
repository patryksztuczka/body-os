import { assert, describe, it } from "@effect/vitest";
import { verifyPassword } from "better-auth/crypto";
import { Effect, Redacted } from "effect";

import { newUserId, passwordCredential } from "./credentials.ts";

const verified = (hash: string, password: string) =>
  Effect.promise(() => verifyPassword({ hash, password }));

describe("passwordCredential", () => {
  it.effect("hashes the password the way better-auth's Sign-in checks it", () =>
    Effect.gen(function* () {
      const credential = yield* passwordCredential(Redacted.make("correct horse"));
      const hash = Redacted.value(credential.passwordHash);

      assert.notInclude(hash, "correct horse");
      assert.isTrue(yield* verified(hash, "correct horse"));
      assert.isFalse(yield* verified(hash, "wrong horse"));
    }),
  );

  it.effect("refuses a password shorter than better-auth accepts", () =>
    Effect.gen(function* () {
      const error = yield* passwordCredential(Redacted.make("short")).pipe(Effect.flip);

      assert.strictEqual(error._tag, "PasswordLengthError");
    }),
  );

  it.effect("gives each credential and User an id shaped like better-auth's own", () =>
    Effect.gen(function* () {
      const first = yield* passwordCredential(Redacted.make("correct horse"));
      const second = yield* passwordCredential(Redacted.make("correct horse"));
      const userId = yield* newUserId;

      assert.match(first.id, /^[A-Za-z0-9]{32}$/);
      assert.match(userId, /^[A-Za-z0-9]{32}$/);
      assert.notStrictEqual(first.id, second.id);
    }),
  );
});
