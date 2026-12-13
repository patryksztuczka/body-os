import { Day } from "@body-os/domain/telemetry/day";
import { describe, expect, it } from "vite-plus/test";

import {
  dayMarksOf,
  longDayLabel,
  monthOf,
  monthRangeOf,
  monthTitle,
  shiftDay,
  shiftMonth,
  weekOf,
  weekStartOf,
} from "./calendar.ts";
import {
  activityOf,
  bench,
  plannedWorkoutOf,
  strengthSessionOf,
} from "./testing/training-in-memory.ts";

const day = (text: string) => Day.make(text);

describe("calendar", () => {
  it("starts the week on Monday, on a Sunday too", () => {
    expect(weekStartOf(day("2026-12-06"))).toBe("2026-11-30");
    expect(weekStartOf(day("2026-12-07"))).toBe("2026-12-07");
    expect(weekOf(day("2026-12-10")).at(-1)).toBe("2026-12-13");
  });

  it("steps over months, years and a shorter month", () => {
    expect(shiftDay(day("2026-12-31"), 1)).toBe("2027-01-01");
    expect(shiftMonth(day("2027-01-31"), 1)).toBe("2027-02-28");
  });

  it("covers a month with whole weeks", () => {
    expect(monthRangeOf(day("2026-12-10"))).toStrictEqual({ from: "2026-11-30", to: "2027-01-03" });
    expect(monthOf(day("2027-02-10"))).toHaveLength(4);
    expect(monthOf(day("2026-11-10"))).toHaveLength(6);
  });

  it("names days and months in Polish", () => {
    expect(longDayLabel(day("2026-12-10"))).toBe("Czwartek, 10 grudnia");
    expect(monthTitle(day("2026-12-10"))).toBe("Grudzień 2026");
  });

  it("marks planned, sent, finished and draft days, and leaves skipped ones blank", () => {
    const planned = (id: number, changes: Partial<Parameters<typeof plannedWorkoutOf>[1]>) =>
      plannedWorkoutOf(`00000000-0000-4000-b000-00000000000${id}`, {
        title: "Góra A",
        exercises: [],
        ...changes,
      });

    const marks = dayMarksOf({
      planned: [
        planned(1, { day: day("2026-12-01"), syncStatus: "synced" }),
        planned(2, { day: day("2026-12-02"), syncStatus: "dirty" }),
        planned(3, { day: day("2026-12-03"), status: "skipped" }),
        planned(4, { day: day("2026-12-04"), status: "completed" }),
      ],
      load: undefined,
      drafts: [
        strengthSessionOf("00000000-0000-4000-a000-000000000001", {
          day: day("2026-12-04"),
          exercises: [{ exerciseId: bench.id, sets: [] }],
          status: "draft",
        }),
      ],
      activities: [],
    });

    expect([...marks].map(([marked, kinds]) => [marked, [...kinds]])).toStrictEqual([
      ["2026-12-04", ["draft", "confirmed"]],
      ["2026-12-01", ["synced"]],
      ["2026-12-02", ["waiting"]],
    ]);
  });

  it("marks the Days of the watch's Activities next to the other marks", () => {
    const marks = dayMarksOf({
      planned: [],
      load: undefined,
      drafts: [
        strengthSessionOf("00000000-0000-4000-a000-000000000001", {
          day: day("2026-12-04"),
          exercises: [],
          status: "draft",
        }),
      ],
      activities: [
        activityOf("00000000-0000-4000-8000-0000000000d1", { day: day("2026-12-04") }),
        activityOf("00000000-0000-4000-8000-0000000000d2", { day: day("2026-12-04") }),
        activityOf("00000000-0000-4000-8000-0000000000d3", { day: day("2026-12-05") }),
      ],
    });

    expect([...marks].map(([marked, kinds]) => [marked, [...kinds]])).toStrictEqual([
      ["2026-12-04", ["draft", "activity"]],
      ["2026-12-05", ["activity"]],
    ]);
  });
});
