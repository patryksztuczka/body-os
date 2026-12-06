import { Day } from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryDayRangeTooLongError,
  TelemetryInvalidDayRangeError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { DateTime, Result } from "effect";

const DEFAULT_BACKFILL_CHUNK_DAYS = 14;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInMonth = (year: number, month: number): number => {
  if (month === 2) return isLeapYear(year) ? 29 : 28;

  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;

  return 31;
};

const parseDayParts = (day: Day) => ({
  year: Number(day.slice(0, 4)),
  month: Number(day.slice(5, 7)),
  day: Number(day.slice(8, 10)),
});

const formatDay = (year: number, month: number, day: number): Day =>
  Day.make(
    `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  );

export const nextDay = (day: Day): Day => {
  const parts = parseDayParts(day);
  const maxDay = daysInMonth(parts.year, parts.month);

  if (parts.day < maxDay) return formatDay(parts.year, parts.month, parts.day + 1);

  if (parts.month < 12) return formatDay(parts.year, parts.month + 1, 1);

  return formatDay(parts.year + 1, 1, 1);
};

export const dayOf = (moment: DateTime.Utc): Day => Day.make(DateTime.formatIsoDateUtc(moment));

export const addDays = (day: Day, days: number): Day =>
  dayOf(DateTime.add(DateTime.makeUnsafe(`${day}T00:00:00.000Z`), { days }));

export const countDays = (range: DayRange): number =>
  Math.round(
    (DateTime.makeUnsafe(`${range.to}T00:00:00.000Z`).epochMilliseconds -
      DateTime.makeUnsafe(`${range.from}T00:00:00.000Z`).epochMilliseconds) /
      86_400_000,
  ) + 1;

export const lastDays = (to: Day, days: number): DayRange => ({
  from: addDays(to, -(Math.max(1, Math.trunc(days)) - 1)),
  to,
});

export const validateDayRange = (
  from: Day,
  to: Day,
): Result.Result<DayRange, TelemetryInvalidDayRangeError> =>
  from <= to
    ? Result.succeed({ from, to })
    : Result.fail(new TelemetryInvalidDayRangeError({ from, to }));

export const validateBoundedDayRange = (
  from: Day,
  to: Day,
  maximumDays: number,
): Result.Result<DayRange, TelemetryInvalidDayRangeError | TelemetryDayRangeTooLongError> =>
  Result.flatMap(validateDayRange(from, to), (range) =>
    countDays(range) <= maximumDays
      ? Result.succeed(range)
      : Result.fail(new TelemetryDayRangeTooLongError({ from, to, maximumDays })),
  );

export const enumerateDays = (range: DayRange): ReadonlyArray<Day> => {
  const days: Array<Day> = [];
  let current = range.from;

  while (current <= range.to) {
    days.push(current);
    current = nextDay(current);
  }

  return days;
};

export const chunkDayRange = (
  range: DayRange,
  maxDaysPerChunk: number = DEFAULT_BACKFILL_CHUNK_DAYS,
): ReadonlyArray<DayRange> => {
  const size = Math.max(1, Math.trunc(maxDaysPerChunk));
  const days = enumerateDays(range);
  const chunks: Array<DayRange> = [];

  for (let index = 0; index < days.length; index += size) {
    const start = days[index];
    const end = days[Math.min(index + size - 1, days.length - 1)];

    if (start !== undefined && end !== undefined) {
      chunks.push({ from: start, to: end });
    }
  }

  return chunks;
};
