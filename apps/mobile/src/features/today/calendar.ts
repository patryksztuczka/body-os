import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

export type CalendarDay = {
  readonly key: Day;
  readonly weekday: string;
  readonly dayOfMonth: number;
  readonly longLabel: string;
};

const LOCALE = "pl-PL";

export const localNow = () =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() });

export const lastSevenDays = (today: DateTime.Zoned): ReadonlyArray<CalendarDay> =>
  Array.from({ length: 7 }, (_, index) => {
    const day = DateTime.subtract(today, { days: 6 - index });

    return {
      key: Day.make(DateTime.formatIsoDate(day)),
      weekday: DateTime.format(day, { locale: LOCALE, weekday: "short" }),
      dayOfMonth: DateTime.getPart(day, "day"),
      longLabel: DateTime.format(day, {
        locale: LOCALE,
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    };
  });
