import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { dayTitle, nextDay, previousDay, weekdayOf } from "./calendar.ts";
import { clockText, eatenAtOn, parseClock, timeOf } from "./clock.ts";

describe("parseClock", () => {
  it("reads a time typed with a colon, a dot or nothing between", () => {
    expect(parseClock("7:55")).toStrictEqual(Option.some({ hours: 7, minutes: 55 }));
    expect(parseClock("19.05")).toStrictEqual(Option.some({ hours: 19, minutes: 5 }));
    expect(parseClock(" 1230 ")).toStrictEqual(Option.some({ hours: 12, minutes: 30 }));
  });

  it("refuses a time that is not on a clock", () => {
    expect(parseClock("24:00")).toStrictEqual(Option.none());
    expect(parseClock("7:61")).toStrictEqual(Option.none());
    expect(parseClock("obiad")).toStrictEqual(Option.none());
  });
});

describe("eatenAtOn", () => {
  it("places the wall clock time on the day with the offset of that moment", () => {
    const eatenAt = eatenAtOn(Day.make("2026-12-06"), { hours: 7, minutes: 5 });

    expect(timeOf(eatenAt)).toBe("7:05");
    expect(DateTime.formatIsoOffset(eatenAt)).toMatch(
      /^2026-12-06T07:05:00\.000(Z|[+-]\d{2}:\d{2})$/,
    );
    expect(clockText({ hours: 13, minutes: 0 })).toBe("13:00");
  });
});

describe("calendar", () => {
  const today = Day.make("2026-12-06");

  it("steps across months", () => {
    expect(previousDay(Day.make("2026-12-01"))).toBe("2026-11-30");
    expect(nextDay(Day.make("2026-12-31"))).toBe("2027-01-01");
  });

  it("names today, yesterday and older days in Polish", () => {
    expect(dayTitle(today, today)).toBe("Dziś, 6 grudnia");
    expect(dayTitle(Day.make("2026-12-05"), today)).toBe("Wczoraj, 5 grudnia");
    expect(dayTitle(Day.make("2026-12-04"), today)).toBe("4 grudnia");
    expect(weekdayOf(today)).toBe("Niedziela");
  });
});
