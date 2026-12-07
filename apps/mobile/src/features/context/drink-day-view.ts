import { GlassMl, WaterGlasses } from "@body-os/domain/context/drink";
import type { Drink, DrinkKind, WaterGoal } from "@body-os/domain/context/drink";
import { DateTime, Duration, Option, Schema } from "effect";

import { m } from "../../paraglide/messages.js";

export type Clock = { readonly hours: number; readonly minutes: number };

export type DrinkMoment = "now" | "quarter" | "hour" | "other";

export const DRINK_MOMENTS: ReadonlyArray<DrinkMoment> = ["now", "quarter", "hour", "other"];

export const GLASS_SIZES: ReadonlyArray<GlassMl> = [200, 250, 300, 330, 500].map((ml) =>
  GlassMl.make(ml),
);

const CLOCK = /^(\d{1,2})[:.]?(\d{2})$/;

const HOURS_IN_DAY = 24;

const MINUTES_IN_HOUR = 60;

const HOURS_SHOWN_ALONE = 5;

const QUARTER_MINUTES = 15;

export const drinksOf = (drinks: ReadonlyArray<Drink>, kind: DrinkKind): ReadonlyArray<Drink> =>
  drinks.filter((drink) => drink.kind === kind);

export const timeOf = (moment: DateTime.Zoned): string => {
  const { hour, minute } = DateTime.toParts(moment);

  return `${hour}:${String(minute).padStart(2, "0")}`;
};

export const tileMetaOf = (drinks: ReadonlyArray<Drink>): string => {
  const last = drinks.at(-1);

  return last === undefined
    ? m.drinks_tile_none()
    : m.drinks_tile_meta({ count: drinks.length, time: timeOf(last.drunkAt) });
};

export const kindName: Record<DrinkKind, () => string> = {
  coffee: m.drinks_coffee,
  alcohol: m.drinks_alcohol,
  water: m.drinks_water,
};

const ordinals: ReadonlyArray<() => string> = [
  m.drinks_ordinal_1,
  m.drinks_ordinal_2,
  m.drinks_ordinal_3,
  m.drinks_ordinal_4,
  m.drinks_ordinal_5,
];

export const ordinalLabel = (position: number): string =>
  ordinals[position - 1]?.() ?? m.drinks_ordinal_other({ count: position });

export const positionOf = (drinks: ReadonlyArray<Drink>, drink: Drink): number =>
  drinks.filter(
    (other) =>
      other.kind === drink.kind &&
      other.id !== drink.id &&
      DateTime.toEpochMillis(other.drunkAt) <= DateTime.toEpochMillis(drink.drunkAt),
  ).length + 1;

export const agoText = (drunkAt: DateTime.Zoned, now: DateTime.Zoned): string => {
  const minutesAgo = Math.floor(Duration.toMinutes(DateTime.distance(drunkAt, now)));

  if (minutesAgo < 1) return m.drinks_ago_now();

  if (minutesAgo < MINUTES_IN_HOUR) return m.drinks_ago_minutes({ minutes: minutesAgo });

  const hours = Math.floor(minutesAgo / MINUTES_IN_HOUR);
  const minutes = minutesAgo % MINUTES_IN_HOUR;

  return hours >= HOURS_SHOWN_ALONE || minutes === 0
    ? m.drinks_ago_hours({ hours })
    : m.drinks_ago_hours_minutes({ hours, minutes });
};

export const parseClock = (text: string): Option.Option<Clock> => {
  const match = CLOCK.exec(text.trim());

  if (match === null) return Option.none();

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return hours < HOURS_IN_DAY && minutes < MINUTES_IN_HOUR
    ? Option.some({ hours, minutes })
    : Option.none();
};

const sameDay = (left: DateTime.Zoned, right: DateTime.Zoned) =>
  DateTime.formatIsoDate(left) === DateTime.formatIsoDate(right);

const withOwnOffset = (moment: DateTime.Zoned): DateTime.Zoned =>
  DateTime.setZoneOffset(moment, DateTime.zonedOffset(moment));

const atClockOn = (now: DateTime.Zoned, { hours, minutes }: Clock): DateTime.Zoned => {
  const { year, month, day } = DateTime.toParts(now);

  const wallClock = DateTime.toEpochMillis(
    DateTime.makeUnsafe({
      year,
      month,
      day,
      hour: hours,
      minute: minutes,
      second: 0,
      millisecond: 0,
    }),
  );

  const offsetAt = (epochMillis: number) =>
    DateTime.zonedOffset(DateTime.makeZonedUnsafe(epochMillis, { timeZone: now.zone }));

  return DateTime.makeZonedUnsafe(wallClock - offsetAt(wallClock - offsetAt(wallClock)), {
    timeZone: now.zone,
  });
};

const momentAt = (
  moment: DrinkMoment,
  now: DateTime.Zoned,
  clock: Option.Option<Clock>,
): Option.Option<DateTime.Zoned> => {
  switch (moment) {
    case "now":
      return Option.some(now);
    case "quarter":
      return Option.some(DateTime.subtract(now, { minutes: QUARTER_MINUTES }));
    case "hour":
      return Option.some(DateTime.subtract(now, { hours: 1 }));
    case "other":
      return Option.map(clock, (picked) => atClockOn(now, picked));
  }
};

export const drunkAtOf = (
  moment: DrinkMoment,
  now: DateTime.Zoned,
  clock: Option.Option<Clock> = Option.none(),
): Option.Option<DateTime.Zoned> =>
  momentAt(moment, now, clock).pipe(
    Option.filter(
      (picked) =>
        sameDay(picked, now) && DateTime.toEpochMillis(picked) <= DateTime.toEpochMillis(now),
    ),
    Option.map(withOwnOffset),
  );

export const nowDrunkAt = (now: DateTime.Zoned): DateTime.Zoned => withOwnOffset(now);

export const chipLabel = (moment: DrinkMoment, now: DateTime.Zoned): string => {
  switch (moment) {
    case "now":
      return m.drinks_chip_now({ time: timeOf(now) });
    case "quarter":
      return m.drinks_chip_quarter();
    case "hour":
      return m.drinks_chip_hour();
    case "other":
      return m.drinks_chip_other();
  }
};

export const segmentsFilled = (glasses: number, goal: WaterGoal): number =>
  Math.min(glasses, goal.glasses);

export const stepGlasses = (glasses: WaterGlasses, step: number): Option.Option<WaterGlasses> =>
  Schema.decodeOption(WaterGlasses)(glasses + step);
