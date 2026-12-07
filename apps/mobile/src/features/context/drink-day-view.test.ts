import { DEFAULT_WATER_GOAL, Drink, DrinkId, WaterGlasses } from "@body-os/domain/context/drink";
import type { DrinkKind } from "@body-os/domain/context/drink";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  agoText,
  chipLabel,
  drinksOf,
  drunkAtOf,
  nowDrunkAt,
  ordinalLabel,
  parseClock,
  positionOf,
  segmentsFilled,
  stepGlasses,
  tileMetaOf,
} from "./drink-day-view.ts";

const warsaw = (iso: string) => DateTime.makeZonedUnsafe(iso, { timeZone: "Europe/Warsaw" });

const now = warsaw("2026-12-07T13:52:00.000Z");

const drinkAt = (id: string, kind: DrinkKind, iso: string) =>
  new Drink({
    id: DrinkId.make(id),
    kind,
    day: Day.make("2026-12-07"),
    drunkAt: DateTime.setZoneOffset(DateTime.makeUnsafe(iso), 60 * 60 * 1000),
  });

const morningCoffee = drinkAt(
  "6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e01",
  "coffee",
  "2026-12-07T06:40:00Z",
);

const lateCoffee = drinkAt(
  "6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e02",
  "coffee",
  "2026-12-07T10:05:00Z",
);

const water = drinkAt("6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e03", "water", "2026-12-07T08:00:00Z");

const day = [morningCoffee, water, lateCoffee];

describe("drink day view", () => {
  it("counts the Drinks of one kind and shows when the last one was", () => {
    expect(tileMetaOf(drinksOf(day, "coffee"))).toBe("2× · 11:05");
    expect(tileMetaOf(drinksOf(day, "alcohol"))).toBe("dziś nic");
  });

  it("names the place of a Drink among the same kind that day", () => {
    expect(positionOf(day, morningCoffee)).toBe(1);
    expect(positionOf(day, lateCoffee)).toBe(2);
    expect(positionOf(day, water)).toBe(1);

    const justLogged = drinkAt(
      "6f1c2a4e-1b2c-4d3e-8f40-5a6b7c8d9e04",
      "coffee",
      "2026-12-07T13:52:00Z",
    );

    expect(positionOf(day, justLogged)).toBe(3);
    expect(positionOf([...day, justLogged], justLogged)).toBe(3);
  });

  it("says the place in words up to five and with a number after", () => {
    expect(ordinalLabel(1)).toBe("Pierwsza dziś");
    expect(ordinalLabel(3)).toBe("Trzecia dziś");
    expect(ordinalLabel(5)).toBe("Piąta dziś");
    expect(ordinalLabel(6)).toBe("6. dziś");
  });

  it("says how long ago a Drink was, in minutes, hours and minutes, or whole hours", () => {
    expect(agoText(nowDrunkAt(now), now)).toBe("przed chwilą");
    expect(agoText(warsaw("2026-12-07T13:40:00.000Z"), now)).toBe("12 min temu");
    expect(agoText(lateCoffee.drunkAt, now)).toBe("3 h 47 min temu");
    expect(agoText(warsaw("2026-12-07T11:52:00.000Z"), now)).toBe("2 h temu");
    expect(agoText(morningCoffee.drunkAt, now)).toBe("7 h temu");
  });

  it("sends now with the phone's UTC offset", () => {
    expect(DateTime.formatIsoZoned(nowDrunkAt(now))).toBe("2026-12-07T14:52:00.000+01:00");
  });

  it("moves a Drink back by fifteen minutes or an hour", () => {
    expect(Option.map(drunkAtOf("quarter", now), DateTime.formatIsoZoned)).toStrictEqual(
      Option.some("2026-12-07T14:37:00.000+01:00"),
    );
    expect(Option.map(drunkAtOf("hour", now), DateTime.formatIsoZoned)).toStrictEqual(
      Option.some("2026-12-07T13:52:00.000+01:00"),
    );
  });

  it("puts another time on today and refuses one that has not come yet or left the day", () => {
    expect(
      Option.map(drunkAtOf("other", now, parseClock("9:30")), DateTime.formatIsoZoned),
    ).toStrictEqual(Option.some("2026-12-07T09:30:00.000+01:00"));
    expect(Option.isNone(drunkAtOf("other", now, parseClock("18:00")))).toBe(true);
    expect(Option.isNone(drunkAtOf("other", now, parseClock("25:00")))).toBe(true);
    expect(Option.isNone(drunkAtOf("other", now))).toBe(true);

    const justAfterMidnight = warsaw("2026-12-06T23:20:00.000Z");

    expect(Option.isNone(drunkAtOf("hour", justAfterMidnight))).toBe(true);
  });

  it("labels the moment chips", () => {
    expect(chipLabel("now", now)).toBe("Teraz · 14:52");
    expect(chipLabel("quarter", now)).toBe("−15 min");
    expect(chipLabel("other", now)).toBe("Inna godzina");
  });

  it("fills no more segments than the Water Goal has", () => {
    expect(segmentsFilled(5, DEFAULT_WATER_GOAL)).toBe(5);
    expect(segmentsFilled(11, DEFAULT_WATER_GOAL)).toBe(8);
  });

  it("keeps the Water Goal between one and twenty glasses", () => {
    expect(stepGlasses(DEFAULT_WATER_GOAL.glasses, 1)).toStrictEqual(Option.some(9));
    expect(Option.isNone(stepGlasses(WaterGlasses.make(20), 1))).toBe(true);
    expect(Option.isNone(stepGlasses(WaterGlasses.make(1), -1))).toBe(true);
  });
});
