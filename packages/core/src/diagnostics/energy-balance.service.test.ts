import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
} from "@body-os/domain/body/body-and-labs";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { BodyService } from "../body/index.ts";
import { FoodDaysService } from "../nutrition/index.ts";
import { EnergyBalanceService } from "./energy-balance.service.ts";

const alice = UserId.make("user-alice");

const emptyBody = new BodyAndLabs({
  bodyProfile: Option.none(),
  weight: new WeightSummary({
    weightTrend: [],
    trendKg: Option.none(),
    weeklyChangeKg: Option.none(),
    supersededWeighIns: [],
  }),
  circumferences: new CircumferenceSummary({
    latest: [],
    history: [],
    whtr: Option.none(),
    usNavyEstimatePercent: Option.none(),
  }),
  labPanels: [],
});

const withReads = (reads: Array<string>) =>
  EnergyBalanceService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(FoodDaysService)({
          list: (_userId, from, to) =>
            Effect.sync(() => reads.push(`food ${from}..${to}`)).pipe(Effect.as([])),
        }),
        Layer.mock(BodyService)({
          getBodyAndLabs: (_userId, since) =>
            Effect.sync(() => reads.push(`body since ${Option.getOrElse(since, () => "")}`)).pipe(
              Effect.as(emptyBody),
            ),
        }),
      ),
    ),
  );

describe("EnergyBalanceService", () => {
  it.effect("reads the 28 Days ending today and the Weight Trend from 28 Days before them", () => {
    const reads: Array<string> = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2026-11-28T21:00:00Z")));

      const balance = yield* (yield* EnergyBalanceService).get(alice, {});

      assert.deepStrictEqual([balance.from, balance.to], ["2026-11-01", "2026-11-28"]);
      assert.deepStrictEqual(reads, ["food 2026-11-01..2026-11-28", "body since 2026-10-04"]);
    }).pipe(Effect.provide(withReads(reads)));
  });

  it.effect("ends the window on the Day asked for", () => {
    const reads: Array<string> = [];

    return Effect.gen(function* () {
      const balance = yield* (yield* EnergyBalanceService).get(alice, {
        day: Day.make("2026-03-01"),
      });

      assert.strictEqual(balance.from, "2026-02-02");
      assert.strictEqual(reads[0], "food 2026-02-02..2026-03-01");
    }).pipe(Effect.provide(withReads(reads)));
  });
});
