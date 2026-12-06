import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";

import { dayRange, daysInRange } from "./day-range.ts";

describe("daysInRange", () => {
  it("counts both ends of the range", () => {
    assert.strictEqual(daysInRange(Day.make("2026-12-06"), Day.make("2026-12-06")), 1);
    assert.strictEqual(daysInRange(Day.make("2026-12-01"), Day.make("2026-12-07")), 7);
  });

  it("crosses a month, a year and a leap day", () => {
    assert.strictEqual(daysInRange(Day.make("2026-12-31"), Day.make("2027-01-01")), 2);
    assert.strictEqual(daysInRange(Day.make("2028-02-28"), Day.make("2028-03-01")), 3);
  });
});

describe("dayRange", () => {
  it("accepts a range of one Day", () => {
    const range = dayRange(Day.make("2026-12-06"), Day.make("2026-12-06"));

    assert.isTrue(Result.isSuccess(range));
  });

  it("accepts a range of 366 Days", () => {
    const range = dayRange(Day.make("2028-01-01"), Day.make("2028-12-31"));

    assert.isTrue(Result.isSuccess(range));
  });

  it("refuses a range that ends before it starts", () => {
    const range = dayRange(Day.make("2026-12-06"), Day.make("2026-12-05"));

    assert.isTrue(Result.isFailure(range));
    assert.strictEqual(Result.getOrUndefined(Result.flip(range))?.from, "2026-12-06");
  });

  it("refuses a range longer than 366 Days", () => {
    const range = dayRange(Day.make("2026-01-01"), Day.make("2027-01-02"));

    assert.strictEqual(Result.getOrUndefined(Result.flip(range))?.maximumDays, 366);
  });
});
