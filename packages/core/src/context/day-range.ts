import { CHECK_IN_RANGE_MAX_DAYS } from "@body-os/domain/context/check-in";
import { DayRangeInvalidError } from "@body-os/domain/context/check-in.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import { Result } from "effect";

const MILLISECONDS_PER_DAY = 86_400_000;

const dayNumber = (day: Day) => {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);

  return Date.UTC(year, month - 1, date) / MILLISECONDS_PER_DAY;
};

export const daysInRange = (from: Day, to: Day): number => dayNumber(to) - dayNumber(from) + 1;

export interface DayRange {
  readonly from: Day;
  readonly to: Day;
}

export const dayRange = (from: Day, to: Day): Result.Result<DayRange, DayRangeInvalidError> => {
  const days = daysInRange(from, to);

  return days >= 1 && days <= CHECK_IN_RANGE_MAX_DAYS
    ? Result.succeed({ from, to })
    : Result.fail(new DayRangeInvalidError({ from, to, maximumDays: CHECK_IN_RANGE_MAX_DAYS }));
};
