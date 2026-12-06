import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { eatenAtOn } from "./clock.ts";
import {
  asksToClose,
  foodDayWithout,
  formatTenths,
  formatWhole,
  mealToAdd,
  standingOf,
} from "./food-day-view.ts";
import { entryOf, startingGoal } from "./testing/food-in-memory.ts";

const today = Day.make("2026-12-06");

const yesterday = Day.make("2026-12-05");

const oats = entryOf({
  id: "11111111-1111-4111-8111-111111111111",
  day: today,
  meal: "breakfast",
  time: "7:55",
  name: "Owsianka",
  amount: 300,
  kcalPer100: 100,
  proteinPer100: 5,
});

const skyr = entryOf({
  id: "22222222-2222-4222-8222-222222222222",
  day: today,
  meal: "lunch",
  time: "13:10",
  name: "Skyr",
  amount: 150,
  kcalPer100: 60,
  proteinPer100: 11,
});

const dayWith = (entries: ReadonlyArray<typeof oats>, day: Day = today) =>
  foodDayOf({ day, entries, goal: startingGoal(2350), closedAt: null });

const at = (hours: number) => eatenAtOn(today, { hours, minutes: 0 });

describe("formatWhole", () => {
  it("groups thousands with a space that does not break", () => {
    expect(formatWhole(2350)).toBe("2 350");
    expect(formatWhole(-412.6)).toBe("413");
  });
});

describe("formatTenths", () => {
  it("writes one decimal with a comma", () => {
    expect(formatTenths(2)).toBe("2");
    expect(formatTenths(1.96)).toBe("2");
    expect(formatTenths(1.84)).toBe("1,8");
  });
});

describe("foodDayWithout", () => {
  it("counts the day again without the hidden entries", () => {
    const shown = foodDayWithout(dayWith([oats, skyr]), [oats.id]);

    expect(shown.intake.calories).toBe(90);
    expect(shown.meals.map((meal) => meal.meal)).toStrictEqual(["lunch"]);
    expect(shown.remaining).toBe(2260);
  });
});

describe("mealToAdd", () => {
  it("offers the first meal of the day still to come that has nothing logged", () => {
    expect(mealToAdd(dayWith([oats]), at(9), today)).toBe("lunch");
    expect(mealToAdd(dayWith([oats, skyr]), at(9), today)).toBe("dinner");
    expect(mealToAdd(dayWith([]), at(14), today)).toBe("lunch");
  });

  it("offers the first empty meal of a past day", () => {
    expect(mealToAdd(dayWith([], yesterday), at(9), today)).toBe("breakfast");
  });
});

describe("asksToClose", () => {
  it("asks from 20:00 when today has an entry", () => {
    expect(asksToClose(dayWith([oats]), at(19), today)).toBe(false);
    expect(asksToClose(dayWith([oats]), at(20), today)).toBe(true);
    expect(asksToClose(dayWith([]), at(21), today)).toBe(false);
  });

  it("asks at any hour about a past day that is still open", () => {
    const lateDinner = entryOf({
      id: "44444444-4444-4444-8444-444444444444",
      day: yesterday,
      meal: "dinner",
      time: "19:00",
      name: "Zupa",
      amount: 400,
      kcalPer100: 50,
      proteinPer100: 3,
    });

    expect(asksToClose(dayWith([lateDinner], yesterday), at(9), today)).toBe(true);
  });
});

describe("standingOf", () => {
  const feast = entryOf({
    id: "33333333-3333-4333-8333-333333333333",
    day: today,
    meal: "dinner",
    time: "19:00",
    name: "Pizza",
    amount: 500,
    kcalPer100: 250,
    proteinPer100: 10,
  });

  it("names a day without a goal, open, over the goal and closed", () => {
    const closedAt = DateTime.makeUnsafe("2026-12-06T21:00:00.000Z");

    expect(standingOf(foodDayOf({ day: today, entries: [oats], goal: null, closedAt: null }))).toBe(
      "noGoal",
    );
    expect(standingOf(dayWith([oats]))).toBe("open");
    expect(
      standingOf(
        foodDayOf({ day: today, entries: [feast], goal: startingGoal(1000), closedAt: null }),
      ),
    ).toBe("over");
    expect(
      standingOf(foodDayOf({ day: today, entries: [feast], goal: startingGoal(1000), closedAt })),
    ).toBe("closed");
  });
});
