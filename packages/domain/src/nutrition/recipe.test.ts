import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option, Result } from "effect";

import { Day } from "../telemetry/day.ts";
import { Barcode, ProductName } from "./catalog-product.ts";
import { FoodEntry, FoodEntryId, LoggedServing } from "./food-entry.ts";
import { FoodReference, RecipeId } from "./food-reference.ts";
import { NutritionValues } from "./nutrition-values.ts";
import type { NutritionBasis } from "./nutrition-values.ts";
import {
  checkCookedWeight,
  defaultCookedWeight,
  Ingredient,
  ingredientFields,
  ingredientOfEntry,
  recipeOf,
} from "./recipe.ts";
import { ServingName } from "./serving.ts";

const food = FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make("5900820000165") });

const ingredient = (
  name: string,
  amount: number,
  values: { readonly calories: number; readonly protein: number; readonly fibre?: number },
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
      fibre: values.fibre ?? null,
      salt: null,
    }),
  });

const rice = ingredient("Ryż basmati", 220, { calories: 350, protein: 7 });

const chickenWithRice = [
  ingredient("Pierś z kurczaka", 480, { calories: 97.5, protein: 23.5 }),
  rice,
  ingredient("Mieszanka warzyw", 590, { calories: 40, protein: 2, fibre: 3 }),
  ingredient("Oliwa z oliwek", 30, { calories: 900, protein: 0 }),
  ingredient("Sos sojowy", 50, { calories: 54, protein: 8 }, "ml"),
];

const d2 = recipeOf({
  id: RecipeId.make("6f1c0c1e-2d3b-4f5a-9b6c-7d8e9f0a1b2c"),
  name: ProductName.make("Kurczak z ryżem i warzywami"),
  ingredients: chickenWithRice,
  cookedWeight: 1260,
  servingCount: 3,
});

describe("recipeOf", () => {
  it("gives the D2 example a Serving of 420 g with 590 kcal and 48 g of protein", () => {
    assert.strictEqual(d2.intake.calories, 1771);
    assert.deepStrictEqual(
      d2.servings.map(({ name, amount }) => [name, amount]),
      [["Porcja", 420]],
    );
    assert.strictEqual(d2.servingIntake.calories, 590);
    assert.strictEqual(d2.servingIntake.protein, 48);
  });

  it("states its values per 100 g of the cooked dish", () => {
    assert.strictEqual(d2.nutritionBasis, "g");
    assert.closeTo(d2.nutritionValues.calories, 140.56, 0.01);
    assert.closeTo(d2.nutritionValues.protein, 11.43, 0.01);
  });

  it("knows an optional value when one Ingredient gives it, and not when none does", () => {
    assert.closeTo(d2.nutritionValues.fibre ?? -1, 1.4, 0.01);
    assert.isNull(d2.nutritionValues.sugars);
  });
});

describe("checkCookedWeight", () => {
  it("refuses a Cooked Weight lighter than what the Ingredients' values need", () => {
    const refused = Result.getFailure(checkCookedWeight(chickenWithRice, 150));

    assert.deepStrictEqual(
      Option.map(refused, ({ cookedWeight, minimum }) => [cookedWeight, minimum]),
      Option.some([150, 197]),
    );
    assert.isTrue(Result.isSuccess(checkCookedWeight(chickenWithRice, 1260)));
  });
});

describe("defaultCookedWeight", () => {
  it("adds up the Ingredients' Amounts", () => {
    assert.strictEqual(defaultCookedWeight(chickenWithRice), 1370);
  });
});

describe("ingredientOfEntry", () => {
  it("keeps the Food Entry's food, Amount, Serving and Nutrition Snapshot", () => {
    const serving = new LoggedServing({ name: ServingName.make("Opakowanie"), count: 1.5 });

    const eatenAt = DateTime.makeZonedUnsafe("2026-12-06T13:00:00+01:00", {
      timeZone: DateTime.zoneMakeOffset(60 * 60 * 1000),
    });

    const entry = new FoodEntry({
      id: FoodEntryId.make("00000000-0000-4000-8000-000000000001"),
      day: Day.make("2026-12-06"),
      meal: "lunch",
      eatenAt,
      food,
      name: rice.name,
      brand: null,
      amount: 300,
      serving,
      nutritionBasis: "g",
      nutritionValues: rice.nutritionValues,
    });

    assert.deepStrictEqual(
      ingredientOfEntry(entry),
      new Ingredient({ ...ingredientFields(rice), amount: 300, serving }),
    );
  });
});
