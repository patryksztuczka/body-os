import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { dayOf, weekOf, weeksEndingWith } from "./week.ts";

const day = (value: string) => Day.make(value);

describe("weekOf", () => {
  it("runs from Monday to Sunday", () => {
    assert.deepStrictEqual(weekOf(day("2026-12-02")), {
      start: day("2026-11-30"),
      end: day("2026-12-06"),
    });
  });

  it("puts a Monday and a Sunday in the same week", () => {
    assert.deepStrictEqual(weekOf(day("2026-11-30")), weekOf(day("2026-12-06")));
  });

  it("crosses a year boundary", () => {
    assert.deepStrictEqual(weekOf(day("2027-01-01")), {
      start: day("2026-12-28"),
      end: day("2027-01-03"),
    });
  });

  it("handles a leap day", () => {
    assert.deepStrictEqual(weekOf(day("2028-02-29")), {
      start: day("2028-02-28"),
      end: day("2028-03-05"),
    });
  });
});

describe("weeksEndingWith", () => {
  it("reaches back to the Monday of the earliest week", () => {
    assert.deepStrictEqual(weeksEndingWith(weekOf(day("2026-12-02")), 12), {
      start: day("2026-09-14"),
      end: day("2026-12-06"),
    });
  });
});

describe("dayOf", () => {
  it("takes the calendar date in UTC", () => {
    assert.strictEqual(dayOf(DateTime.makeUnsafe("2026-12-06T23:59:59.000Z")), "2026-12-06");
  });
});
