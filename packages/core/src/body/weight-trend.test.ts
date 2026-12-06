import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { weeklyChange, weightTrend } from "./weight-trend.ts";

const START = DateTime.makeUnsafe("2026-03-02T06:30:00.000Z");

const onDay = (day: number, weightKg: number) => ({
  takenAt: DateTime.add(START, { hours: day * 24 }),
  weightKg,
});

const trendOf = (
  weighIns: ReadonlyArray<{ readonly takenAt: DateTime.Utc; readonly weightKg: number }>,
) => weightTrend(weighIns).map((point) => point.trendKg);

describe("weightTrend", () => {
  it("starts at the first Weigh-in", () => {
    assert.deepStrictEqual(trendOf([onDay(0, 82.4)]), [82.4]);
  });

  it("moves a quarter of the way toward a Weigh-in one day later", () => {
    assert.deepStrictEqual(trendOf([onDay(0, 80), onDay(1, 81)]), [80, 80.25]);
  });

  it("moves further toward a Weigh-in after a gap of several days", () => {
    assert.deepStrictEqual(trendOf([onDay(0, 80), onDay(3, 84)]), [80, 82.3125]);
  });

  it("barely moves for a second Weigh-in minutes after the first", () => {
    const [, second] = trendOf([
      onDay(0, 80),
      { takenAt: DateTime.add(START, { minutes: 5 }), weightKg: 82 },
    ]);

    assert.closeTo(second ?? 0, 80, 0.01);
  });

  it("orders Weigh-ins by when they were taken", () => {
    assert.deepStrictEqual(trendOf([onDay(1, 81), onDay(0, 80)]), [80, 80.25]);
  });

  it("smooths a daily water swing to a fraction of its size", () => {
    const noisy = Array.from({ length: 30 }, (_, day) => onDay(day, day % 2 === 0 ? 80 : 81));
    const lastWeek = trendOf(noisy).slice(-7);

    assert.isBelow(Math.max(...lastWeek) - Math.min(...lastWeek), 0.3);
    assert.closeTo(lastWeek.at(-1) ?? 0, 80.5, 0.2);
  });
});

describe("weeklyChange", () => {
  it("is unknown for a single Weigh-in", () => {
    assert.isTrue(Option.isNone(weeklyChange(weightTrend([onDay(0, 80)]))));
  });

  it("is unknown until the Weigh-ins span a week", () => {
    const sixDays = Array.from({ length: 7 }, (_, day) => onDay(day, 80 - day * 0.1));

    assert.isTrue(Option.isNone(weeklyChange(weightTrend(sixDays))));
  });

  it("is zero for a steady weight", () => {
    const steady = Array.from({ length: 14 }, (_, day) => onDay(day, 80));

    assert.deepStrictEqual(weeklyChange(weightTrend(steady)), Option.some(0));
  });

  it("follows a steady loss of 0.1 kg a day as about 0.7 kg a week", () => {
    const losing = Array.from({ length: 22 }, (_, day) => onDay(day, 85 - day * 0.1));

    assert.closeTo(Option.getOrThrow(weeklyChange(weightTrend(losing))), -0.7, 0.01);
  });

  it("reads the trend from before a gap in Weigh-ins", () => {
    const withGap = [onDay(0, 80), onDay(1, 80), onDay(10, 79), onDay(11, 79)];
    const trend = weightTrend(withGap);

    assert.closeTo(Option.getOrThrow(weeklyChange(trend)), (trend.at(-1)?.trendKg ?? 0) - 80, 1e-9);
  });
});
