import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";

import { m } from "../../paraglide/messages.js";

const LOCALE = "pl-PL";

const noonOf = (day: Day) => DateTime.makeUnsafe(`${day}T12:00:00.000Z`);

const dayOfMoment = (moment: DateTime.Utc) => Day.make(DateTime.formatIsoDate(moment));

export const previousDay = (day: Day): Day =>
  dayOfMoment(DateTime.subtract(noonOf(day), { days: 1 }));

export const nextDay = (day: Day): Day => dayOfMoment(DateTime.add(noonOf(day), { days: 1 }));

const dateOf = (day: Day) =>
  DateTime.format(noonOf(day), { locale: LOCALE, timeZone: "UTC", day: "numeric", month: "long" });

const capitalised = (text: string) => text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1);

export const weekdayOf = (day: Day): string =>
  capitalised(DateTime.format(noonOf(day), { locale: LOCALE, timeZone: "UTC", weekday: "long" }));

export const dayTitle = (day: Day, today: Day): string => {
  if (day === today) return m.food_day_today({ date: dateOf(day) });

  return day === previousDay(today)
    ? m.food_day_yesterday({ date: dateOf(day) })
    : capitalised(dateOf(day));
};

export const dayShortLabel = (day: Day, today: Day): string => {
  if (day === today) return m.food_day_short_today();

  return day === previousDay(today) ? m.food_day_short_yesterday() : dateOf(day);
};

export const tableDateOf = (day: Day): string =>
  DateTime.format(noonOf(day), {
    locale: LOCALE,
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "numeric",
  });
