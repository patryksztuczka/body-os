import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";

import { recurrenceDays } from "./recurrence.ts";

const first = Day.make("2026-12-21");

describe("recurrenceDays", () => {
  it("is the first Day alone without a recurrence", () => {
    assert.deepStrictEqual(recurrenceDays(first, undefined), [first]);
  });

  it("repeats every week up to and including the last Day, over the new year", () => {
    assert.deepStrictEqual(
      recurrenceDays(first, { pattern: "weekly", until: Day.make("2027-01-04") }),
      ["2026-12-21", "2026-12-28", "2027-01-04"].map((day) => Day.make(day)),
    );
  });

  it("repeats every second week", () => {
    assert.deepStrictEqual(
      recurrenceDays(first, { pattern: "biweekly", until: Day.make("2027-01-17") }),
      ["2026-12-21", "2027-01-04"].map((day) => Day.make(day)),
    );
  });
});
