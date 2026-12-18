import { WeighIn } from "@body-os/domain/body/weigh-in";
import type { WeighInSource } from "@body-os/domain/body/weigh-in";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { nearestAppleHealthWeighIn, supersession } from "./weigh-in-supersession.ts";

const MORNING = DateTime.makeUnsafe("2026-12-10T08:00:00.000Z");

const weighIn = (minutesAfterMorning: number, weightKg: number, source: WeighInSource) =>
  new WeighIn({
    takenAt: DateTime.add(MORNING, { minutes: minutesAfterMorning }),
    weightKg,
    source,
    biaReading: Option.none(),
  });

describe("nearestAppleHealthWeighIn", () => {
  it("finds an Apple Health Weigh-in exactly 2 hours away in either direction", () => {
    const before = weighIn(-120, 82.1, "apple-health");
    const after = weighIn(120, 82.3, "apple-health");

    assert.deepStrictEqual(nearestAppleHealthWeighIn([before], MORNING), Option.some(before));
    assert.deepStrictEqual(nearestAppleHealthWeighIn([after], MORNING), Option.some(after));
  });

  it("ignores an Apple Health Weigh-in a millisecond past 2 hours", () => {
    const late = new WeighIn({
      takenAt: DateTime.add(MORNING, { hours: 2, milliseconds: 1 }),
      weightKg: 82.3,
      source: "apple-health",
      biaReading: Option.none(),
    });

    assert.isTrue(Option.isNone(nearestAppleHealthWeighIn([late], MORNING)));
  });

  it("picks the nearer of two Apple Health Weigh-ins", () => {
    const earlier = weighIn(-90, 82.1, "apple-health");
    const nearer = weighIn(30, 82.4, "apple-health");

    assert.deepStrictEqual(
      nearestAppleHealthWeighIn([earlier, nearer], MORNING),
      Option.some(nearer),
    );
  });

  it("never matches a manual Weigh-in", () => {
    assert.isTrue(Option.isNone(nearestAppleHealthWeighIn([weighIn(5, 82, "manual")], MORNING)));
  });
});

describe("supersession", () => {
  it("supersedes a manual Weigh-in by the Apple Health Weigh-in taken after it", () => {
    const manual = weighIn(0, 82, "manual");
    const scale = weighIn(22, 82.4, "apple-health");

    const { counted, superseded } = supersession([manual, scale]);

    assert.deepStrictEqual(counted, [scale]);
    assert.deepStrictEqual(
      superseded.map((each) => [each.weighIn, each.supersededBy]),
      [[manual, scale]],
    );
  });

  it("supersedes a manual Weigh-in by the Apple Health Weigh-in taken before it", () => {
    const scale = weighIn(-60, 82.4, "apple-health");
    const manual = weighIn(0, 82, "manual");

    const { counted, superseded } = supersession([scale, manual]);

    assert.deepStrictEqual(counted, [scale]);
    assert.deepStrictEqual(
      superseded.map((each) => each.supersededBy),
      [scale],
    );
  });

  it("names the nearest Apple Health Weigh-in when two are within 2 hours", () => {
    const early = weighIn(-100, 82.6, "apple-health");
    const manual = weighIn(0, 82, "manual");
    const near = weighIn(15, 82.4, "apple-health");

    assert.deepStrictEqual(
      supersession([early, manual, near]).superseded.map((each) => each.supersededBy),
      [near],
    );
  });

  it("counts a manual Weigh-in with no Apple Health Weigh-in nearby", () => {
    const manual = weighIn(0, 82, "manual");
    const evening = weighIn(600, 83, "apple-health");

    assert.deepStrictEqual(supersession([manual, evening]), {
      counted: [manual, evening],
      superseded: [],
    });
  });

  it("never supersedes an Apple Health Weigh-in", () => {
    const first = weighIn(0, 82.4, "apple-health");
    const second = weighIn(10, 82.3, "apple-health");

    assert.deepStrictEqual(supersession([first, second]), {
      counted: [first, second],
      superseded: [],
    });
  });
});
