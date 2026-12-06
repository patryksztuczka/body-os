import type { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option } from "effect";

export type Clock = { readonly hours: number; readonly minutes: number };

const CLOCK = /^(\d{1,2})[:.]?(\d{2})$/;

const HOURS_IN_DAY = 24;

const MINUTES_IN_HOUR = 60;

export const parseClock = (text: string): Option.Option<Clock> => {
  const match = CLOCK.exec(text.trim());

  if (match === null) return Option.none();

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return hours < HOURS_IN_DAY && minutes < MINUTES_IN_HOUR
    ? Option.some({ hours, minutes })
    : Option.none();
};

export const clockOf = (moment: DateTime.Zoned): Clock => {
  const { hour, minute } = DateTime.toParts(moment);

  return { hours: hour, minutes: minute };
};

export const clockText = ({ hours, minutes }: Clock): string =>
  `${hours}:${String(minutes).padStart(2, "0")}`;

export const timeOf = (moment: DateTime.Zoned): string => clockText(clockOf(moment));

const localOffsetAt = (epochMillis: number) =>
  DateTime.zonedOffset(
    DateTime.makeZonedUnsafe(epochMillis, { timeZone: DateTime.zoneMakeLocal() }),
  );

export const eatenAtOn = (day: Day, { hours, minutes }: Clock): DateTime.Zoned => {
  const wallClock = DateTime.toEpochMillis(
    DateTime.makeUnsafe({
      year: Number(day.slice(0, 4)),
      month: Number(day.slice(5, 7)),
      day: Number(day.slice(8, 10)),
      hour: hours,
      minute: minutes,
      second: 0,
      millisecond: 0,
    }),
  );

  const offset = localOffsetAt(wallClock - localOffsetAt(wallClock));

  return DateTime.makeZonedUnsafe(wallClock - offset, { timeZone: offset });
};
