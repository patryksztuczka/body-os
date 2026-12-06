import { CheckInStore } from "@body-os/core/context";
import { Energy, Note, Soreness, Tag } from "@body-os/domain/context/check-in";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { CheckInRepository } from "./check-in.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const firstLog = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const secondLog = DateTime.makeUnsafe("2026-12-06T21:00:00.000Z");

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-alice', 'Alice', 'alice@example.com', true),
           ('user-bob', 'Bob', 'bob@example.com', true)
  `;
});

const CheckInStoreOnPostgres = CheckInRepository.layer.pipe(
  Layer.provideMerge(Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer))),
);

const emptyCheckIn = { tags: [], energy: null, soreness: null, note: null } as const;

describe("CheckInStore on Postgres", () => {
  layer(CheckInStoreOnPostgres)((it) => {
    it.effect("saves a Check-in and reads it back for its Day", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;
        const day = Day.make("2026-11-02");

        const saved = yield* store.save({
          userId: alice,
          day,
          tags: [Tag.make("późna kolacja"), Tag.make("kofeina >15:00")],
          energy: Energy.make(2),
          soreness: Soreness.make(4),
          note: Note.make("Ciężki trening nóg"),
          loggedAt: firstLog,
        });

        const found = yield* store.findByDay(alice, day);

        assert.strictEqual(saved.day, "2026-11-02");
        assert.deepStrictEqual<ReadonlyArray<string>>(saved.tags, [
          "późna kolacja",
          "kofeina >15:00",
        ]);
        assert.strictEqual(saved.energy, 2);
        assert.strictEqual(saved.soreness, 4);
        assert.strictEqual(saved.note, "Ciężki trening nóg");
        assert.isTrue(DateTime.Equivalence(saved.createdAt, firstLog));
        assert.deepStrictEqual(Option.getOrUndefined(found), saved);
      }),
    );

    it.effect("replaces the Check-in of a Day logged again and keeps when it was created", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;
        const day = Day.make("2026-11-03");

        yield* store.save({
          userId: alice,
          day,
          tags: [Tag.make("alkohol")],
          energy: Energy.make(3),
          soreness: null,
          note: Note.make("Urodziny"),
          loggedAt: firstLog,
        });

        const replaced = yield* store.save({
          userId: alice,
          day,
          ...emptyCheckIn,
          tags: [Tag.make("sauna")],
          loggedAt: secondLog,
        });

        const forDay = yield* store.listBetween(alice, day, day);

        assert.deepStrictEqual<ReadonlyArray<string>>(replaced.tags, ["sauna"]);
        assert.isNull(replaced.energy);
        assert.isNull(replaced.note);
        assert.isTrue(DateTime.Equivalence(replaced.createdAt, firstLog));
        assert.isTrue(DateTime.Equivalence(replaced.updatedAt, secondLog));
        assert.strictEqual(forDay.length, 1);
      }),
    );

    it.effect("reports a Day without a Check-in", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;

        const found = yield* store.findByDay(alice, Day.make("2026-01-01"));

        assert.isTrue(Option.isNone(found));
      }),
    );

    it.effect("lists the Check-ins of a range of Days, both ends included, oldest first", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;

        for (const day of ["2026-10-12", "2026-10-10", "2026-10-11", "2026-10-09", "2026-10-13"]) {
          yield* store.save({
            userId: alice,
            day: Day.make(day),
            ...emptyCheckIn,
            loggedAt: firstLog,
          });
        }

        const listed = yield* store.listBetween(
          alice,
          Day.make("2026-10-10"),
          Day.make("2026-10-12"),
        );

        assert.deepStrictEqual(
          listed.map((checkIn) => checkIn.day),
          ["2026-10-10", "2026-10-11", "2026-10-12"],
        );
      }),
    );

    it.effect("keeps one User's Check-ins and Tags from another", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;
        const day = Day.make("2026-09-01");

        yield* store.save({
          userId: alice,
          day,
          ...emptyCheckIn,
          tags: [Tag.make("zimny prysznic")],
          loggedAt: firstLog,
        });
        yield* store.save({
          userId: bob,
          day,
          ...emptyCheckIn,
          tags: [Tag.make("drzemka")],
          loggedAt: firstLog,
        });

        const forBob = yield* store.findByDay(bob, day);

        const bobsRange = yield* store.listBetween(
          bob,
          Day.make("2026-01-01"),
          Day.make("2026-12-31"),
        );

        const bobsTags = yield* store.listLoggedTags(bob);
        const alicesTags = yield* store.listLoggedTags(alice);

        assert.deepStrictEqual<ReadonlyArray<string> | undefined>(
          Option.getOrUndefined(forBob)?.tags,
          ["drzemka"],
        );
        assert.deepStrictEqual(
          bobsRange.map((checkIn) => checkIn.day),
          ["2026-09-01"],
        );
        assert.deepStrictEqual<ReadonlyArray<string>>(bobsTags, ["drzemka"]);
        assert.isTrue(alicesTags.includes(Tag.make("zimny prysznic")));
        assert.isFalse(alicesTags.includes(Tag.make("drzemka")));
      }),
    );

    it.effect("deletes a User's Check-ins with the User", () =>
      Effect.gen(function* () {
        const store = yield* CheckInStore;
        const sql = yield* SqlClient.SqlClient;
        const carol = UserId.make("user-carol");
        const day = Day.make("2026-08-01");

        yield* sql`
          insert into "users" ("id", "name", "email", "emailVerified")
          values ('user-carol', 'Carol', 'carol@example.com', true)
        `;
        yield* store.save({ userId: carol, day, ...emptyCheckIn, loggedAt: firstLog });
        yield* sql`delete from "users" where "id" = 'user-carol'`;

        assert.isTrue(Option.isNone(yield* store.findByDay(carol, day)));
      }),
    );
  });
});
