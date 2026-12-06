import { Schema } from "effect";

export const CALORIES_MAX = 900;

export const GRAMS_MAX = 100;

export const NutritionBasis = Schema.Literals(["g", "ml"]);

export type NutritionBasis = typeof NutritionBasis.Type;

export const Calories = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: CALORIES_MAX }),
);

export const Grams = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: GRAMS_MAX }));

export class NutritionValues extends Schema.Class<
  NutritionValues,
  { readonly brand: unique symbol }
>("NutritionValues")({
  calories: Calories,
  protein: Grams,
  carbohydrates: Grams,
  fat: Grams,
  sugars: Schema.NullOr(Grams),
  saturatedFat: Schema.NullOr(Grams),
  fibre: Schema.NullOr(Grams),
  salt: Schema.NullOr(Grams),
}) {}
