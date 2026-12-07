import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { Day } from "@body-os/domain/telemetry/day";
import { describe, expect, it } from "vite-plus/test";

import { eatenAtOn } from "./clock.ts";
import {
  amountOf,
  changeOf,
  changesOf,
  draftOf,
  hasChanges,
  quantityCaption,
  steppedDown,
  steppedUp,
  withUnit,
} from "./entry-draft.ts";
import { entryOf } from "./testing/food-in-memory.ts";

const day = Day.make("2026-12-06");

const dayEntryOf = (spec: Parameters<typeof entryOf>[0]): FoodDayEntry => {
  const [entry] = foodDayOf({ day, entries: [entryOf(spec)], goal: null, closedAt: null }).meals[0]!
    .entries;

  return entry!;
};

const yoghurt = dayEntryOf({
  id: "11111111-1111-4111-8111-111111111111",
  day,
  meal: "breakfast",
  time: "7:55",
  name: "Jogurt",
  amount: 300,
  kcalPer100: 100,
  proteinPer100: 5,
  serving: { name: "opakowanie", count: 2 },
});

const rice = dayEntryOf({
  id: "22222222-2222-4222-8222-222222222222",
  day,
  meal: "lunch",
  time: "13:00",
  name: "Ryż",
  amount: 120,
  kcalPer100: 130,
  proteinPer100: 3,
});

describe("draftOf", () => {
  it("starts from the logged serving count", () => {
    const draft = draftOf(yoghurt);

    expect(draft.unit).toStrictEqual({ name: ServingName.make("opakowanie"), size: 150 });
    expect(draft.quantity).toBe(2);
    expect(amountOf(draft)).toBe(300);
    expect(quantityCaption(yoghurt.nutritionBasis, draft)).toBe("opakowania · 300 g");
    expect(hasChanges(yoghurt, draft)).toBe(false);
  });

  it("starts from grams when nothing was counted in servings", () => {
    const draft = draftOf(rice);

    expect(draft.unit).toBeNull();
    expect(draft.quantity).toBe(120);
    expect(quantityCaption(rice.nutritionBasis, draft)).toBe("g");
  });
});

describe("stepping", () => {
  it("steps servings by a half and grams by ten", () => {
    expect(steppedUp(draftOf(yoghurt)).quantity).toBe(2.5);
    expect(steppedDown(draftOf(rice)).quantity).toBe(110);
  });

  it("never steps below one step", () => {
    const small = { ...draftOf(rice), quantity: 10 };

    expect(steppedDown(small).quantity).toBe(10);
  });
});

describe("withUnit", () => {
  it("keeps the amount when switching to grams", () => {
    expect(withUnit(draftOf(yoghurt), null).quantity).toBe(300);
  });

  it("starts at one serving when switching to a serving", () => {
    const inGrams = { ...draftOf(yoghurt), unit: null, quantity: 700 };

    expect(withUnit(inGrams, { name: ServingName.make("porcja"), size: 30 }).quantity).toBe(1);
  });
});

describe("changesOf", () => {
  it("sends the new amount and serving when the portion changed", () => {
    const draft = steppedUp(draftOf(yoghurt));

    expect(changesOf(yoghurt, draft)).toMatchObject({ amount: 375 });
    expect(changesOf(yoghurt, draft).serving?.count).toBe(2.5);
    expect(changeOf(yoghurt, draft).calories).toBe(75);
  });

  it("sends only the meal and the time when the portion stayed", () => {
    const eatenAt = eatenAtOn(day, { hours: 9, minutes: 15 });
    const changes = changesOf(rice, { ...draftOf(rice), meal: "breakfast", eatenAt });

    expect(Object.keys(changes)).toStrictEqual(["meal", "eatenAt"]);
    expect(changes.meal).toBe("breakfast");
  });
});
