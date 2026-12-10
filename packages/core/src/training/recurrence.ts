import type { Day } from "@body-os/domain/telemetry/day";
import type { Recurrence, RecurrencePattern } from "@body-os/domain/training/planned-workout";

import { addDays } from "./week.ts";

const INTERVAL_DAYS: Readonly<Record<RecurrencePattern, number>> = { weekly: 7, biweekly: 14 };

export const recurrenceDays = (
  first: Day,
  recurrence: Recurrence | undefined,
): ReadonlyArray<Day> => {
  const days = [first];

  if (recurrence === undefined) {
    return days;
  }

  const interval = INTERVAL_DAYS[recurrence.pattern];
  let next = addDays(first, interval);

  while (next <= recurrence.until) {
    days.push(next);
    next = addDays(next, interval);
  }

  return days;
};
