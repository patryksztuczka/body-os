import { CredentialId, UserStore } from "@body-os/core/identity";
import { User, UserId } from "@body-os/domain/identity/user";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Redacted, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PgTestLayer } from "./testing/pg-test.ts";
import { UserRepository } from "./user.repository.ts";

const signedUpAt = DateTime.makeUnsafe("2026-12-01T08:00:00.000Z");

const changedAt = DateTime.makeUnsafe("2026-12-06T21:00:00.000Z");

const credential = (id: string, passwordHash: string) => ({
  id: CredentialId.make(id),
  passwordHash: Redacted.make(passwordHash),
});

const StoredUser = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  emailVerified: Schema.Boolean,
});

const StoredCredential = Schema.Struct({
  id: CredentialId,
  accountId: UserId,
  password: Schema.String,
  updatedAt: Schema.DateTimeUtcFromDate,
});

const storedUser = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    return yield* SqlSchema.findOne({
      Request: Schema.String,
      Result: StoredUser,
      execute: (userId) => sql`
        select "name", "email", "emailVerified" from "users" where "id" = ${userId}
      `,
    })(id);
  }).pipe(Effect.orDie);

const storedCredentials = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    return yield* SqlSchema.findAll({
      Request: Schema.String,
      Result: StoredCredential,
      execute: (userId) => sql`
        select "id", "accountId", "password", "updatedAt" from "accounts"
        where "userId" = ${userId} and "providerId" = 'credential'
      `,
    })(id);
  }).pipe(Effect.orDie);

const seedSocialUser = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-carol', 'Carol', 'carol@example.com', true)
  `;
  yield* sql`
    insert into "accounts" ("id", "accountId", "providerId", "userId", "updatedAt")
    values ('account-carol-github', '4242', 'github', 'user-carol', now())
  `;
});

const UserStoreOnPostgres = UserRepository.layer.pipe(
  Layer.provideMerge(Layer.effectDiscard(seedSocialUser).pipe(Layer.provideMerge(PgTestLayer))),
);

describe("UserStore on Postgres", () => {
  layer(UserStoreOnPostgres)((it) => {
    it.effect("signs up a User with a verified email and a password credential", () =>
      Effect.gen(function* () {
        const store = yield* UserStore;

        const user = yield* store.signUp({
          id: UserId.make("user-alice"),
          name: "Alice",
          email: "alice@example.com",
          credential: credential("credential-alice", "hash-1"),
          signedUpAt,
        });

        assert.deepStrictEqual(
          user,
          new User({ id: UserId.make("user-alice"), name: "Alice", email: "alice@example.com" }),
        );
        assert.deepStrictEqual(yield* storedUser("user-alice"), {
          name: "Alice",
          email: "alice@example.com",
          emailVerified: true,
        });

        const [stored, ...others] = yield* storedCredentials("user-alice");

        assert.lengthOf(others, 0);
        assert.strictEqual(stored?.id, "credential-alice");
        assert.strictEqual(stored?.accountId, "user-alice");
        assert.strictEqual(stored?.password, "hash-1");
      }),
    );

    it.effect("refuses a second Sign-up with the same email and keeps the first User", () =>
      Effect.gen(function* () {
        const store = yield* UserStore;

        yield* store.signUp({
          id: UserId.make("user-bob"),
          name: "Bob",
          email: "bob@example.com",
          credential: credential("credential-bob", "hash-bob"),
          signedUpAt,
        });

        const error = yield* store
          .signUp({
            id: UserId.make("user-bob-again"),
            name: "Bob Again",
            email: "bob@example.com",
            credential: credential("credential-bob-again", "hash-other"),
            signedUpAt,
          })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "UserEmailTakenError");
        assert.deepStrictEqual(yield* storedCredentials("user-bob-again"), []);
        assert.strictEqual((yield* storedCredentials("user-bob"))[0]?.password, "hash-bob");
      }),
    );

    it.effect("replaces the password of a User who has one", () =>
      Effect.gen(function* () {
        const store = yield* UserStore;

        yield* store.signUp({
          id: UserId.make("user-dave"),
          name: "Dave",
          email: "dave@example.com",
          credential: credential("credential-dave", "hash-old"),
          signedUpAt,
        });

        const user = yield* store.setPassword({
          email: "dave@example.com",
          credential: credential("credential-unused", "hash-new"),
          changedAt,
        });

        const credentials = yield* storedCredentials("user-dave");

        assert.strictEqual(user.id, "user-dave");
        assert.lengthOf(credentials, 1);
        assert.strictEqual(credentials[0]?.id, "credential-dave");
        assert.strictEqual(credentials[0]?.password, "hash-new");
        assert.isTrue(DateTime.Equivalence(credentials[0]?.updatedAt ?? signedUpAt, changedAt));
      }),
    );

    it.effect("gives a password to a User who signs in only through a social provider", () =>
      Effect.gen(function* () {
        const store = yield* UserStore;

        const user = yield* store.setPassword({
          email: "carol@example.com",
          credential: credential("credential-carol", "hash-carol"),
          changedAt,
        });

        const credentials = yield* storedCredentials("user-carol");

        assert.strictEqual(user.id, "user-carol");
        assert.lengthOf(credentials, 1);
        assert.strictEqual(credentials[0]?.id, "credential-carol");
        assert.strictEqual(credentials[0]?.accountId, "user-carol");
        assert.strictEqual(credentials[0]?.password, "hash-carol");
      }),
    );

    it.effect("refuses to set the password of an email no User has", () =>
      Effect.gen(function* () {
        const store = yield* UserStore;

        const error = yield* store
          .setPassword({
            email: "nobody@example.com",
            credential: credential("credential-nobody", "hash"),
            changedAt,
          })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "UserNotFoundError");
      }),
    );
  });
});
