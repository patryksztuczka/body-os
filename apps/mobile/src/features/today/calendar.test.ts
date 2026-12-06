import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { lastSevenDays } from "./calendar.ts";

const inWarsaw = (iso: string) => DateTime.makeZonedUnsafe(iso, { timeZone: "Europe/Warsaw" });

describe("lastSevenDays", () => {
  it("ends on today and reaches back across a month boundary", () => {
    const days = lastSevenDays(inWarsaw("2026-12-03T08:00:00Z"));

    expect(days.map((day) => day.key)).toStrictEqual([
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
    ]);
    expect(days.map((day) => day.dayOfMonth)).toStrictEqual([27, 28, 29, 30, 1, 2, 3]);
  });

  it("names the days in Polish", () => {
    const today = lastSevenDays(inWarsaw("2026-12-03T08:00:00Z")).at(-1);

    expect(today?.weekday).toBe("czw.");
    expect(today?.longLabel).toBe("czwartek, 3 grudnia");
  });

  it("counts days in the local zone, not in UTC", () => {
    const days = lastSevenDays(inWarsaw("2026-12-03T23:30:00Z"));

    expect(days.at(-1)?.key).toBe("2026-12-04");
  });

  it("keeps seven distinct days across the spring clock change", () => {
    const days = lastSevenDays(inWarsaw("2026-03-31T10:00:00Z"));

    expect(days.map((day) => day.key)).toStrictEqual([
      "2026-03-25",
      "2026-03-26",
      "2026-03-27",
      "2026-03-28",
      "2026-03-29",
      "2026-03-30",
      "2026-03-31",
    ]);
  });
});
