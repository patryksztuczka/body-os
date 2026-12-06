import { DateTime, Option, Schema } from "effect";

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isCalendarDay = (value: string) =>
  Option.match(DateTime.make(`${value}T00:00:00.000Z`), {
    onNone: () => false,
    onSome: (midnight) => DateTime.formatIsoDateUtc(midnight) === value,
  });

export const Day = Schema.String.check(
  Schema.isPattern(DAY_PATTERN),
  Schema.makeFilter(isCalendarDay, { expected: "a calendar date written YYYY-MM-DD" }),
).pipe(Schema.brand("Day"));

export type Day = typeof Day.Type;
