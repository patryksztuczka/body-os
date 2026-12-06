import { Schema } from "effect";

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTHS_WITH_30_DAYS: ReadonlySet<number> = new Set([4, 6, 9, 11]);

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInMonth = (year: number, month: number) => {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }

  return MONTHS_WITH_30_DAYS.has(month) ? 30 : 31;
};

export const isValidCalendarDay = (value: string) => {
  const match = DAY_PATTERN.exec(value);

  if (match === null) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
};

export const Day = Schema.String.check(
  Schema.isPattern(DAY_PATTERN),
  Schema.makeFilter(isValidCalendarDay, { expected: "a calendar date as YYYY-MM-DD" }),
).pipe(Schema.brand("Day"));

export type Day = typeof Day.Type;
