import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { eatenAtOn } from "./clock.ts";
import {
  afterAdding,
  defaultPortionOf,
  equivalentCaption,
  foodUnitsOf,
  intakeOfPortion,
  pickOf,
} from "./food-portion.ts";
import { highlighted, matchesQuery } from "./food-search-view.ts";
import { clockFor, FoodTarget, toLog } from "./food-target.ts";
import { copyButtonLabel } from "./labels.ts";
import { entryOf, productOf, startingGoal } from "./testing/food-in-memory.ts";

const day = Day.make("2026-12-06");

const twarogSpec = {
  barcode: "5900820000028",
  name: "Twaróg półtłusty",
  brand: "Pilos",
  kcalPer100: 133,
  proteinPer100: 18,
  servings: [],
} as const;

const twarog = productOf({
  ...twarogSpec,
  servings: [
    { name: "Opakowanie", amount: 250 },
    { name: "Łyżka", amount: 15 },
  ],
});

const at = (hours: number, minutes: number) => eatenAtOn(day, { hours, minutes });

const emptyDay = foodDayOf({ day, entries: [], goal: startingGoal(2000), closedAt: null });

describe("clockFor", () => {
  const dinner = FoodTarget.Meal({ day, meal: "dinner", clock: undefined });

  it("keeps a time the user picked", () => {
    const picked = FoodTarget.Meal({ day, meal: "dinner", clock: { hours: 20, minutes: 15 } });

    expect(clockFor(picked, emptyDay, at(9, 0), day)).toStrictEqual({ hours: 20, minutes: 15 });
  });

  it("joins a meal already logged at its time", () => {
    const logged = foodDayOf({
      day,
      entries: [
        entryOf({
          id: "44444444-4444-4444-8444-444444444444",
          day,
          meal: "dinner",
          time: "18:40",
          name: "Ryż",
          amount: 100,
          kcalPer100: 130,
          proteinPer100: 3,
        }),
      ],
      goal: null,
      closedAt: null,
    });

    expect(clockFor(dinner, logged, at(21, 0), day)).toStrictEqual({ hours: 18, minutes: 40 });
  });

  it("logs a past day's meal at its usual hour", () => {
    expect(clockFor(dinner, emptyDay, at(9, 0), Day.make("2026-12-07"))).toStrictEqual({
      hours: 19,
      minutes: 0,
    });
  });

  it("logs today's meal now while it is that meal's time, else at its usual hour", () => {
    expect(clockFor(dinner, emptyDay, at(17, 30), day)).toStrictEqual({ hours: 17, minutes: 30 });
    expect(
      clockFor(
        FoodTarget.Meal({ day, meal: "breakfast", clock: undefined }),
        emptyDay,
        at(17, 30),
        day,
      ),
    ).toStrictEqual({ hours: 8, minutes: 0 });
  });
});

describe("toLog", () => {
  it("puts the picked food in the target meal at the clock on the target day", () => {
    const log = toLog(
      FoodTarget.Meal({ day, meal: "lunch", clock: undefined }),
      { hours: 13, minutes: 5 },
      pickOf(twarog, { unit: { name: ServingName.make("Opakowanie"), size: 250 }, quantity: 2 }),
    );

    expect(log.meal).toBe("lunch");
    expect(log.amount).toBe(500);
    expect(log.serving).toStrictEqual(
      new LoggedServing({ name: ServingName.make("Opakowanie"), count: 2 }),
    );
    expect(log.eatenAt === undefined ? "" : DateTime.formatIsoOffset(log.eatenAt)).toMatch(
      /^2026-12-06T13:05:00/,
    );
  });
});

describe("defaultPortionOf", () => {
  it("repeats the last serving, else takes the first serving, else 100 g", () => {
    expect(
      defaultPortionOf(twarog, {
        amount: 30,
        serving: new LoggedServing({ name: ServingName.make("Łyżka"), count: 2 }),
      }),
    ).toStrictEqual({ unit: { name: "Łyżka", size: 15 }, quantity: 2 });
    expect(defaultPortionOf(twarog, { amount: 180, serving: null })).toStrictEqual({
      unit: null,
      quantity: 180,
    });
    expect(defaultPortionOf(twarog, undefined)).toStrictEqual({
      unit: { name: "Opakowanie", size: 250 },
      quantity: 1,
    });
    expect(defaultPortionOf(productOf({ ...twarogSpec, servings: [] }), undefined)).toStrictEqual({
      unit: null,
      quantity: 100,
    });
  });

  it("offers the product's servings and grams", () => {
    expect(foodUnitsOf(twarog, { unit: null, quantity: 100 })).toStrictEqual([
      { name: "Opakowanie", size: 250 },
      { name: "Łyżka", size: 15 },
      null,
    ]);
  });
});

describe("the serving screen's lines", () => {
  it("says how many packs the typed grams make", () => {
    expect(equivalentCaption(twarog, { unit: null, quantity: 325 })).toBe("≈ 1,3 opakowania");
    expect(
      equivalentCaption(twarog, {
        unit: { name: ServingName.make("Łyżka"), size: 15 },
        quantity: 1,
      }),
    ).toBe("g");
  });

  it("says what is left of the goal after adding, or how far over it goes", () => {
    const adding = intakeOfPortion(twarog, { unit: null, quantity: 250 });

    expect(afterAdding(emptyDay, adding)).toBe("Białko 45 z 165 g · zostanie 1\u00a0667 kcal");
    expect(
      afterAdding(
        foodDayOf({
          day,
          entries: [
            entryOf({
              id: "55555555-5555-4555-8555-555555555555",
              day,
              meal: "lunch",
              time: "13:00",
              name: "Pierogi",
              amount: 1000,
              kcalPer100: 180,
              proteinPer100: 1,
            }),
          ],
          goal: startingGoal(2000),
          closedAt: null,
        }),
        adding,
      ),
    ).toBe("Białko 55 z 165 g · ponad cel o 133 kcal");
  });
});

describe("search matching", () => {
  it("matches the start of words without Polish letters and marks the match", () => {
    expect(matchesQuery("Twaróg półtłusty", "twar polt")).toBe(true);
    expect(matchesQuery("Twaróg półtłusty", "rog")).toBe(false);
    expect(highlighted("Twaróg półtłusty", "twaro")).toStrictEqual([
      { text: "Twaró", matched: true },
      { text: "g półtłusty", matched: false },
    ]);
  });
});

describe("copyButtonLabel", () => {
  it("counts the chosen items in Polish", () => {
    expect(copyButtonLabel(0, "0")).toBe("Zaznacz, co skopiować");
    expect(copyButtonLabel(1, "120")).toBe("Dodaj 1 pozycję · 120 kcal");
    expect(copyButtonLabel(3, "300")).toBe("Dodaj 3 pozycje · 300 kcal");
    expect(copyButtonLabel(5, "500")).toBe("Dodaj 5 pozycji · 500 kcal");
    expect(copyButtonLabel(12, "900")).toBe("Dodaj 12 pozycji · 900 kcal");
  });
});
