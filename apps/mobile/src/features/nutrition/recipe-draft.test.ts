import { Barcode, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";
import { Ingredient } from "@body-os/domain/nutrition/recipe";
import { Day } from "@body-os/domain/telemetry/day";
import { Option, Result } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { mealOf } from "./food-day-view.ts";
import {
  checkDraft,
  cookedWeightOf,
  detailsOf,
  draftOfMeal,
  newRecipeDraft,
  servingPreview,
  totalIntake,
  withIngredients,
  withoutIngredient,
} from "./recipe-draft.ts";
import { entryOf } from "./testing/food-in-memory.ts";

const food = FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") });

const ingredient = (
  name: string,
  amount: number,
  values: { readonly calories: number; readonly protein: number },
  nutritionBasis: NutritionBasis = "g",
) =>
  new Ingredient({
    food,
    name: ProductName.make(name),
    brand: null,
    amount,
    serving: null,
    nutritionBasis,
    nutritionValues: new NutritionValues({
      calories: values.calories,
      protein: values.protein,
      carbohydrates: 0,
      fat: 0,
      sugars: null,
      saturatedFat: null,
      fibre: null,
      salt: null,
    }),
  });

const chickenWithRice = [
  ingredient("Pierś z kurczaka", 480, { calories: 97.5, protein: 23.5 }),
  ingredient("Ryż basmati", 220, { calories: 350, protein: 7 }),
  ingredient("Mieszanka warzyw", 590, { calories: 40, protein: 2 }),
  ingredient("Oliwa z oliwek", 30, { calories: 900, protein: 0 }),
  ingredient("Sos sojowy", 50, { calories: 54, protein: 8 }, "ml"),
];

const d2 = {
  ...withIngredients(newRecipeDraft, chickenWithRice),
  name: "Kurczak z ryżem i warzywami",
  cookedWeight: 1260,
  servingCount: 3,
};

describe("the recipe builder's numbers", () => {
  it("gives the D2 serving: 420 g, 590 kcal and 48 g of protein", () => {
    expect(totalIntake(d2).calories).toBe(1771);
    expect(
      Option.map(servingPreview(d2), ({ amount, intake }) => [
        amount,
        intake.calories,
        Math.round(intake.protein),
      ]),
    ).toStrictEqual(Option.some([420, 590, 48]));
  });

  it("weighs the dish as its ingredients until the user weighs it", () => {
    const unweighed = { ...d2, cookedWeight: undefined };

    expect(cookedWeightOf(unweighed)).toBe(1370);
    expect(cookedWeightOf(withoutIngredient(unweighed, 2))).toBe(780);
  });

  it("refuses a dish lighter than its ingredients allow", () => {
    const tooLight = { ...d2, cookedWeight: 150 };

    expect(Result.isFailure(checkDraft(tooLight))).toBe(true);
    expect(Option.isNone(servingPreview(tooLight))).toBe(true);
  });

  it("sends only a named recipe with ingredients", () => {
    expect(Option.isNone(detailsOf({ ...d2, name: "  " }))).toBe(true);
    expect(Option.isNone(detailsOf({ ...d2, ingredients: [] }))).toBe(true);
    expect(
      Option.map(detailsOf(d2), (details) => [
        details.name,
        details.ingredients.map(({ amount }) => amount),
        details.cookedWeight,
        details.servingCount,
      ]),
    ).toStrictEqual(Option.some(["Kurczak z ryżem i warzywami", [480, 220, 590, 30, 50], 1260, 3]));
  });

  it("starts from a meal's entries and forgets the meal once the ingredients change", () => {
    const day = Day.make("2026-12-06");

    const lunch = foodDayOf({
      day,
      entries: [
        entryOf({
          id: "11111111-1111-4111-8111-111111111111",
          day,
          meal: "lunch",
          time: "12:40",
          name: "Kefir naturalny",
          amount: 250,
          kcalPer100: 40,
          proteinPer100: 3.2,
        }),
      ],
      goal: null,
      closedAt: null,
    });

    const draft = draftOfMeal({ day, meal: "lunch" }, mealOf(lunch, "lunch")?.entries ?? []);

    expect(draft.fromMeal).toStrictEqual({ day, meal: "lunch" });
    expect(draft.ingredients.map(({ name, amount }) => [name, amount])).toStrictEqual([
      ["Kefir naturalny", 250],
    ]);
    expect(cookedWeightOf(draft)).toBe(250);
    expect(withIngredients(draft, chickenWithRice.slice(0, 1)).fromMeal).toBeUndefined();
  });
});
