import { Day, isValidCalendarDay } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";

import { chunkDayRange, enumerateDays, nextDay, validateDayRange } from "./day-range.ts";

describe("day-range", () => {
  it("validates leap years and rejects nonexistent calendar dates", () => {
    assert.isTrue(isValidCalendarDay("2024-02-29"));
    assert.isFalse(isValidCalendarDay("2025-02-29"));
    assert.isFalse(isValidCalendarDay("2026-04-31"));
    assert.isFalse(isValidCalendarDay("2026-13-01"));
    assert.isFalse(isValidCalendarDay("2026-1-01"));
  });

  it("advances across month, leap-year, and year boundaries", () => {
    assert.strictEqual(nextDay(Day.make("2024-02-28")), "2024-02-29");
    assert.strictEqual(nextDay(Day.make("2024-02-29")), "2024-03-01");
    assert.strictEqual(nextDay(Day.make("2025-02-28")), "2025-03-01");
    assert.strictEqual(nextDay(Day.make("2025-12-31")), "2026-01-01");
  });

  it("enumerates inclusive day ranges", () => {
    const days = enumerateDays({
      from: Day.make("2026-03-30"),
      to: Day.make("2026-04-02"),
    });

    assert.deepStrictEqual(days, [
      Day.make("2026-03-30"),
      Day.make("2026-03-31"),
      Day.make("2026-04-01"),
      Day.make("2026-04-02"),
    ]);
  });

  it("chunks long ranges into non-overlapping inclusive windows", () => {
    const chunks = chunkDayRange(
      {
        from: Day.make("2026-01-01"),
        to: Day.make("2026-01-10"),
      },
      4,
    );

    assert.deepStrictEqual(chunks, [
      { from: Day.make("2026-01-01"), to: Day.make("2026-01-04") },
      { from: Day.make("2026-01-05"), to: Day.make("2026-01-08") },
      { from: Day.make("2026-01-09"), to: Day.make("2026-01-10") },
    ]);
  });

  it("rejects inverted day ranges", () => {
    const result = validateDayRange(Day.make("2026-05-10"), Day.make("2026-05-01"));

    assert.isTrue(Result.isFailure(result));

    if (Result.isFailure(result)) {
      assert.strictEqual(result.failure._tag, "TelemetryInvalidDayRangeError");
    }
  });
});
