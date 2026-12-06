import { CheckIn, Energy, Note, Tag } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { CheckInsService } from "./check-in.service.ts";
import { CheckInStore } from "./check-in.store.ts";
import type { CheckInRecord, CheckInStoreApi } from "./check-in.store.ts";

const alice = UserId.make("user-alice");

const today = Day.make("2026-12-06");

const checkInOf = (record: CheckInRecord) =>
  new CheckIn({
    day: record.day,
    tags: record.tags,
    energy: record.energy,
    soreness: record.soreness,
    note: record.note,
    createdAt: record.loggedAt,
    updatedAt: record.loggedAt,
  });

const withStore = (store: Partial<CheckInStoreApi>) =>
  CheckInsService.layer.pipe(Layer.provide(Layer.mock(CheckInStore)(store)));

const savingStore = withStore({ save: (record) => Effect.succeed(checkInOf(record)) });

describe("CheckInsService", () => {
  it.effect("stamps a Check-in with the current time and clears the fields left out", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T07:30:00.000Z"));
      const checkIns = yield* CheckInsService;

      const logged = yield* checkIns.log(alice, today, {
        energy: Energy.make(4),
        note: Note.make("Krótki sen"),
      });

      assert.strictEqual(DateTime.formatIso(logged.updatedAt), "2026-12-06T07:30:00.000Z");
      assert.deepStrictEqual(logged.tags, []);
      assert.strictEqual(logged.energy, 4);
      assert.isNull(logged.soreness);
      assert.strictEqual(logged.note, "Krótki sen");
    }).pipe(Effect.provide(savingStore)),
  );

  it.effect("saves each Tag once", () =>
    Effect.gen(function* () {
      const checkIns = yield* CheckInsService;

      const logged = yield* checkIns.log(alice, today, {
        tags: [Tag.make("alkohol"), Tag.make("sauna"), Tag.make("alkohol")],
      });

      assert.deepStrictEqual<ReadonlyArray<string>>(logged.tags, ["alkohol", "sauna"]);
    }).pipe(Effect.provide(savingStore)),
  );

  it.effect("fails with CheckInNotFoundError when the Day has no Check-in", () =>
    Effect.gen(function* () {
      const checkIns = yield* CheckInsService;

      const error = yield* Effect.flip(checkIns.get(alice, today));

      assert.deepStrictEqual(error, new CheckInNotFoundError({ day: today }));
    }).pipe(Effect.provide(withStore({ findByDay: () => Effect.succeedNone }))),
  );

  it.effect("refuses a range that ends before it starts without reading the store", () =>
    Effect.gen(function* () {
      const checkIns = yield* CheckInsService;

      const error = yield* Effect.flip(checkIns.list(alice, today, Day.make("2026-12-01")));

      assert.strictEqual(error._tag, "DayRangeInvalidError");
    }).pipe(Effect.provide(withStore({}))),
  );

  it.effect("lists the built-in Tags before the User's own", () =>
    Effect.gen(function* () {
      const checkIns = yield* CheckInsService;

      const tags = yield* checkIns.listTags(alice);

      assert.deepStrictEqual(tags.slice(-1), ["drzemka"]);
      assert.strictEqual(tags[0], "późna kolacja");
    }).pipe(
      Effect.provide(
        withStore({
          listLoggedTags: () => Effect.succeed([Tag.make("drzemka"), Tag.make("sauna")]),
        }),
      ),
    ),
  );
});
