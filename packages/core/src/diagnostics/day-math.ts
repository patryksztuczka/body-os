import {
  DiagnosticsPeriodInvalidError,
  DiagnosticsPeriodTooLongError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Result } from "effect";

const MILLISECONDS_PER_DAY = 86_400_000;

export const parseDayToUtcMillis = (day: Day): number => {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));

  return Date.UTC(year, month - 1, date);
};

export const formatUtcMillisToDay = (utcMillis: number): Day =>
  Day.make(DateTime.formatIso(DateTime.makeUnsafe(utcMillis)).slice(0, 10));

export const shiftDay = (day: Day, deltaDays: number): Day =>
  formatUtcMillisToDay(parseDayToUtcMillis(day) + Math.trunc(deltaDays) * MILLISECONDS_PER_DAY);

export const daysBetween = (from: Day, to: Day): number =>
  Math.round((parseDayToUtcMillis(to) - parseDayToUtcMillis(from)) / MILLISECONDS_PER_DAY);

export const dayOfWeekUtc = (day: Day): number =>
  DateTime.getPartUtc(DateTime.makeUnsafe(parseDayToUtcMillis(day)), "weekDay");

export const isFreeDayNight = (day: Day): boolean => {
  const dow = dayOfWeekUtc(day);

  return dow === 0 || dow === 6;
};

export const utcDayFromDateTime = (dateTime: DateTime.Utc): Day =>
  Day.make(DateTime.formatIso(dateTime).slice(0, 10));

export interface DayPeriod {
  readonly from: Day;
  readonly to: Day;
}

export const validatePeriod = (
  from: Day,
  to: Day,
): Result.Result<DayPeriod, DiagnosticsPeriodInvalidError> =>
  from <= to
    ? Result.succeed({ from, to })
    : Result.fail(new DiagnosticsPeriodInvalidError({ from, to }));

export interface RequestedPeriod {
  readonly from?: Day | undefined;
  readonly to?: Day | undefined;
}

export const resolvePeriod = (
  requested: RequestedPeriod,
  today: Day,
  defaultDays: number,
  maximumDays: number,
): Result.Result<DayPeriod, DiagnosticsPeriodInvalidError | DiagnosticsPeriodTooLongError> => {
  const to = requested.to ?? today;
  const from = requested.from ?? shiftDay(to, -(defaultDays - 1));

  return Result.flatMap(validatePeriod(from, to), (period) =>
    daysBetween(period.from, period.to) + 1 > maximumDays
      ? Result.fail(new DiagnosticsPeriodTooLongError({ ...period, maximumDays }))
      : Result.succeed(period),
  );
};

export const enumeratePeriod = (period: DayPeriod): ReadonlyArray<Day> => {
  const days: Array<Day> = [];
  let current = period.from;

  while (current <= period.to) {
    days.push(current);
    current = shiftDay(current, 1);
  }

  return days;
};
