import { assert, describe, it } from "@effect/vitest";
import { Option, Result } from "effect";

import { checkConsistency, expectedCalories } from "./consistency-check.ts";
import { NutritionValues } from "./nutrition-values.ts";

const twarog: ConstructorParameters<typeof NutritionValues>[0] = {
  calories: 133,
  protein: 18,
  carbohydrates: 3.5,
  fat: 4,
  sugars: 3.5,
  saturatedFat: 2.5,
  fibre: null,
  salt: 0.1,
};

const values = (fields: Partial<typeof twarog>) => new NutritionValues({ ...twarog, ...fields });

const refusal = (checked: ReturnType<typeof checkConsistency>) =>
  Option.map(Result.getFailure(checked), ({ field, actual, expected }) => ({
    field,
    actual,
    expected,
  }));

describe("checkConsistency", () => {
  it("accepts the values printed on a label", () => {
    assert.isTrue(Result.isSuccess(checkConsistency(values({}))));
  });

  it("names the calories when the label scan read kJ instead of kcal", () => {
    assert.deepStrictEqual(
      refusal(checkConsistency(values({ calories: 556 }))),
      Option.some({ field: "calories", actual: 556, expected: 122 }),
    );
  });

  it("refuses Macronutrients that do not fit in 100 g", () => {
    assert.deepStrictEqual(
      refusal(
        checkConsistency(
          values({ calories: 580, protein: 60, carbohydrates: 30, fat: 20, sugars: null }),
        ),
      ),
      Option.some({ field: "macronutrients", actual: 110, expected: 100 }),
    );
  });

  it("refuses Sugars above Carbohydrates and Saturated Fat above Fat", () => {
    assert.deepStrictEqual(
      refusal(checkConsistency(values({ sugars: 35 }))),
      Option.some({ field: "sugars", actual: 35, expected: 3.5 }),
    );
    assert.deepStrictEqual(
      refusal(checkConsistency(values({ saturatedFat: 25 }))),
      Option.some({ field: "saturatedFat", actual: 25, expected: 4 }),
    );
  });

  it("allows Calories within 15% of 4/4/9", () => {
    const protein = (calories: number) =>
      checkConsistency(
        values({
          calories,
          protein: 25,
          carbohydrates: 0,
          fat: 0,
          sugars: null,
          saturatedFat: null,
        }),
      );

    assert.isTrue(Result.isSuccess(protein(115)));
    assert.isTrue(Result.isSuccess(protein(85)));
    assert.isTrue(Result.isFailure(protein(116)));
    assert.isTrue(Result.isFailure(protein(84)));
  });

  it("counts 2 kcal per gram of Fibre", () => {
    const chia = { calories: 486, protein: 17, carbohydrates: 7.7, fat: 31, saturatedFat: 3.3 };

    assert.closeTo(expectedCalories(values({ ...chia, fibre: 34 })), 445.8, 1e-9);
    assert.isTrue(Result.isSuccess(checkConsistency(values({ ...chia, fibre: 34 }))));
    assert.isTrue(Result.isFailure(checkConsistency(values(chia))));
  });

  it("accepts a drink with almost no Calories and no Macronutrients", () => {
    assert.isTrue(
      Result.isSuccess(
        checkConsistency(
          values({
            calories: 0.3,
            protein: 0,
            carbohydrates: 0,
            fat: 0,
            sugars: 0,
            saturatedFat: 0,
          }),
        ),
      ),
    );
  });
});
