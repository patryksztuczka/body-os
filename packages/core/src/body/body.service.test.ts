import { BodyProfile } from "@body-os/domain/body/body-profile";
import { Circumference } from "@body-os/domain/body/circumference";
import type { BodySite } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { UserId } from "@body-os/domain/identity/user";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { BodyService } from "./body.service.ts";
import { BodyStore } from "./body.store.ts";
import type { BodyStoreApi } from "./body.store.ts";

const alice = UserId.make("user-alice");

const weighIn = (takenAt: string, weightKg: number) =>
  new WeighIn({
    takenAt: DateTime.makeUnsafe(takenAt),
    weightKg,
    source: "apple-health",
    biaReading: Option.none(),
  });

const circumference = (day: string, site: Circumference["site"], centimetres: number) =>
  new Circumference({ day: Day.make(day), site, centimetres });

const withStore = (store: Partial<BodyStoreApi>) =>
  BodyService.layer.pipe(Layer.provide(Layer.mock(BodyStore)(store)));

const emptyStore: Partial<BodyStoreApi> = {
  findBodyProfile: () => Effect.succeedNone,
  listWeighIns: () => Effect.succeed([]),
  listCircumferences: () => Effect.succeed([]),
  listLabPanels: () => Effect.succeed([]),
};

describe("BodyService.logBodyMeasurement", () => {
  it.effect("keeps the last of two Weigh-ins taken at the same time", () =>
    Effect.gen(function* () {
      const body = yield* BodyService;

      const saved = yield* body.logBodyMeasurement(alice, {
        weighIns: [
          weighIn("2026-11-20T06:00:00.000Z", 82),
          weighIn("2026-11-20T06:00:00.000Z", 81.8),
        ],
        circumferences: [
          circumference("2026-11-20", "waist", 88),
          circumference("2026-11-20", "waist", 87.5),
          circumference("2026-11-20", "neck", 39),
        ],
      });

      assert.deepStrictEqual(
        saved.weighIns.map((each) => each.weightKg),
        [81.8],
      );
      assert.deepStrictEqual(
        saved.circumferences.map((each) => each.centimetres),
        [87.5, 39],
      );
    }).pipe(
      Effect.provide(
        withStore({ saveMeasurements: (_userId, measurements) => Effect.succeed(measurements) }),
      ),
    ),
  );
});

describe("BodyService.getBodyAndLabs", () => {
  it.effect("shows 90 days of Weigh-ins but computes the Weight Trend from all of them", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-01T12:00:00.000Z"));
      const body = yield* BodyService;

      const { weight } = yield* body.getBodyAndLabs(alice, Option.none());

      assert.deepStrictEqual(
        weight.weightTrend.map((point) => point.weighIn.weightKg),
        [84],
      );
      assert.deepStrictEqual(weight.trendKg, Option.some(82.3125));
    }).pipe(
      Effect.provide(
        withStore({
          ...emptyStore,
          listWeighIns: () =>
            Effect.succeed([
              weighIn("2026-09-01T06:00:00.000Z", 80),
              weighIn("2026-09-04T06:00:00.000Z", 84),
            ]),
        }),
      ),
    ),
  );

  it.effect(
    "lists the latest Circumference per site and computes WHtR and the US Navy Estimate from them",
    () =>
      Effect.gen(function* () {
        const body = yield* BodyService;

        const { circumferences } = yield* body.getBodyAndLabs(
          alice,
          Option.some(Day.make("2026-01-01")),
        );

        assert.deepStrictEqual(
          circumferences.latest.map((each) => [each.site, each.centimetres]),
          [
            ["waist", 90],
            ["neck", 40],
          ],
        );
        assert.deepStrictEqual(circumferences.whtr, Option.some(0.5));
        assert.closeTo(Option.getOrThrow(circumferences.usNavyEstimatePercent), 18.37, 0.01);
      }).pipe(
        Effect.provide(
          withStore({
            ...emptyStore,
            findBodyProfile: () =>
              Effect.succeedSome(new BodyProfile({ heightCm: 180, sex: "male" })),
            listCircumferences: () =>
              Effect.succeed([
                circumference("2026-10-01", "waist", 94),
                circumference("2026-10-01", "neck", 40),
                circumference("2026-11-01", "waist", 90),
              ]),
          }),
        ),
      ),
  );

  it.effect("has no WHtR without a Body Profile", () =>
    Effect.gen(function* () {
      const body = yield* BodyService;

      const { circumferences } = yield* body.getBodyAndLabs(alice, Option.none());

      assert.isTrue(Option.isNone(circumferences.whtr));
      assert.isTrue(Option.isNone(circumferences.usNavyEstimatePercent));
    }).pipe(
      Effect.provide(
        withStore({
          ...emptyStore,
          listCircumferences: () => Effect.succeed([circumference("2026-11-01", "waist", 90)]),
        }),
      ),
    ),
  );
});

describe("BodyService.replaceCircumferencesForDay", () => {
  it.effect("deduplicates entries by site and stamps the day when targetDay is omitted", () =>
    Effect.gen(function* () {
      const calls: Array<{
        readonly day: Day;
        readonly circumferences: ReadonlyArray<Circumference>;
      }> = [];

      const saved = yield* Effect.gen(function* () {
        const body = yield* BodyService;

        return yield* body.replaceCircumferencesForDay(
          alice,
          Day.make("2026-11-20"),
          Option.none(),
          [
            { site: "waist", centimetres: 90 },
            { site: "waist", centimetres: 88.5 },
            { site: "neck", centimetres: 39 },
          ],
        );
      }).pipe(
        Effect.provide(
          withStore({
            replaceCircumferencesForDay: (_userId, day, circumferences) => {
              calls.push({ day, circumferences });

              return Effect.succeed(circumferences);
            },
          }),
        ),
      );

      assert.deepStrictEqual(calls, [
        {
          day: Day.make("2026-11-20"),
          circumferences: [
            circumference("2026-11-20", "waist", 88.5),
            circumference("2026-11-20", "neck", 39),
          ],
        },
      ]);
      assert.deepStrictEqual(saved, [
        circumference("2026-11-20", "waist", 88.5),
        circumference("2026-11-20", "neck", 39),
      ]);
    }),
  );

  it.effect("moves circumferences to targetDay while replacing the original day", () =>
    Effect.gen(function* () {
      const calls: Array<{
        readonly day: Day;
        readonly circumferences: ReadonlyArray<Circumference>;
      }> = [];

      const saved = yield* Effect.gen(function* () {
        const body = yield* BodyService;

        return yield* body.replaceCircumferencesForDay(
          alice,
          Day.make("2026-11-20"),
          Option.some(Day.make("2026-11-22")),
          [{ site: "waist", centimetres: 87 }],
        );
      }).pipe(
        Effect.provide(
          withStore({
            replaceCircumferencesForDay: (_userId, day, circumferences) => {
              calls.push({ day, circumferences });

              return Effect.succeed(circumferences);
            },
          }),
        ),
      );

      assert.deepStrictEqual(calls, [
        {
          day: Day.make("2026-11-20"),
          circumferences: [circumference("2026-11-22", "waist", 87)],
        },
      ]);
      assert.deepStrictEqual(saved, [circumference("2026-11-22", "waist", 87)]);
    }),
  );
});

describe("BodyService.deleteCircumference", () => {
  it.effect("forwards deleting a single site or an entire day to the store", () =>
    Effect.gen(function* () {
      const calls: Array<{ readonly day: Day; readonly site: Option.Option<BodySite> }> = [];

      yield* Effect.gen(function* () {
        const body = yield* BodyService;

        yield* body.deleteCircumference(alice, Day.make("2026-11-20"), Option.some("waist"));
        yield* body.deleteCircumference(alice, Day.make("2026-11-20"), Option.none());
      }).pipe(
        Effect.provide(
          withStore({
            deleteCircumference: (_userId, day, site) => {
              calls.push({ day, site });

              return Effect.void;
            },
          }),
        ),
      );

      assert.deepStrictEqual(calls, [
        { day: Day.make("2026-11-20"), site: Option.some("waist") },
        { day: Day.make("2026-11-20"), site: Option.none() },
      ]);
    }),
  );
});

describe("BodyService.updateWeighIn", () => {
  it.effect("forwards the original timestamp and updated Weigh-in to the store", () =>
    Effect.gen(function* () {
      const original = DateTime.makeUnsafe("2026-11-20T06:00:00.000Z");
      const updated = weighIn("2026-11-21T07:00:00.000Z", 81.2);

      const calls: Array<{ readonly originalTakenAt: DateTime.Utc; readonly weighIn: WeighIn }> =
        [];

      const saved = yield* Effect.gen(function* () {
        const body = yield* BodyService;

        return yield* body.updateWeighIn(alice, original, updated);
      }).pipe(
        Effect.provide(
          withStore({
            updateWeighIn: (_userId, originalTakenAt, next) => {
              calls.push({ originalTakenAt, weighIn: next });

              return Effect.succeed(next);
            },
          }),
        ),
      );

      assert.strictEqual(calls.length, 1);
      assert.isTrue(
        DateTime.Equivalence(calls[0]?.originalTakenAt ?? DateTime.makeUnsafe(0), original),
      );
      assert.deepStrictEqual(calls[0]?.weighIn, updated);
      assert.deepStrictEqual(saved, updated);
    }),
  );
});

describe("BodyService.deleteWeighIn", () => {
  it.effect("forwards takenAt to the store", () =>
    Effect.gen(function* () {
      const takenAt = DateTime.makeUnsafe("2026-11-20T06:00:00.000Z");
      const deleted: Array<DateTime.Utc> = [];

      yield* Effect.gen(function* () {
        const body = yield* BodyService;

        yield* body.deleteWeighIn(alice, takenAt);
      }).pipe(
        Effect.provide(
          withStore({
            deleteWeighIn: (_userId, timestamp) => {
              deleted.push(timestamp);

              return Effect.void;
            },
          }),
        ),
      );

      assert.strictEqual(deleted.length, 1);
      assert.isTrue(DateTime.Equivalence(deleted[0] ?? DateTime.makeUnsafe(0), takenAt));
    }),
  );
});
