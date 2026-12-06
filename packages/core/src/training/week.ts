import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

export interface Week {
  readonly start: Day;
  readonly end: Day;
}

const DAYS_PER_WEEK = 7;

const midnightOf = (day: Day) => DateTime.makeUnsafe(`${day}T00:00:00.000Z`);

export const addDays = (day: Day, days: number): Day =>
  Day.make(DateTime.formatIsoDateUtc(DateTime.add(midnightOf(day), { days })));

export const dayOf = (instant: DateTime.Utc): Day => Day.make(DateTime.formatIsoDateUtc(instant));

export const weekOf = (day: Day): Week => {
  const daysSinceMonday = (DateTime.getPartUtc(midnightOf(day), "weekDay") + 6) % DAYS_PER_WEEK;
  const start = addDays(day, -daysSinceMonday);

  return { start, end: addDays(start, DAYS_PER_WEEK - 1) };
};

export const weeksEndingWith = (week: Week, weeks: number): Week => ({
  start: addDays(week.start, -(weeks - 1) * DAYS_PER_WEEK),
  end: week.end,
});

export const isWithin = (week: Week, day: Day) => day >= week.start && day <= week.end;
