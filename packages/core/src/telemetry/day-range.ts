import { Day } from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { TelemetryInvalidDayRangeError } from "@body-os/domain/telemetry/telemetry.errors";
import { Result } from "effect";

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

export const validateDayRange = (
  from: Day,
  to: Day,
): Result.Result<DayRange, TelemetryInvalidDayRangeError> =>
  from <= to
    ? Result.succeed({ from, to })
    : Result.fail(new TelemetryInvalidDayRangeError({ from, to }));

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
