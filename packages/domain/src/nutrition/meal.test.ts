import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { defaultMeal } from "./meal.ts";

const at = (time: string, offsetHours: number) =>
  DateTime.makeZonedUnsafe(
    `2026-12-06T${time}:00${offsetHours >= 0 ? "+" : "-"}0${Math.abs(offsetHours)}:00`,
    { timeZone: DateTime.zoneMakeOffset(offsetHours * 60 * 60 * 1000) },
  );

describe("defaultMeal", () => {
  it("picks the Meal from the local hour of Eaten At", () => {
    assert.deepStrictEqual(
      ["03:59", "04:00", "10:59", "11:00", "15:59", "16:00", "21:59", "22:00"].map((time) =>
        defaultMeal(at(time, 1)),
      ),
      ["snack", "breakfast", "breakfast", "lunch", "lunch", "dinner", "dinner", "snack"],
    );
  });

  it("reads the hour in the User's offset, not in UTC", () => {
    assert.strictEqual(defaultMeal(at("19:30", 1)), "dinner");
    assert.strictEqual(defaultMeal(at("07:30", -5)), "breakfast");
  });
});
