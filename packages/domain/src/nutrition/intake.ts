import { Schema } from "effect";

import type { NutritionValues } from "./nutrition-values.ts";

const PER_100 = 100;

export const toTenths = (value: number) => Math.round(value * 10) / 10;

export class Intake extends Schema.Class<Intake, { readonly brand: unique symbol }>("Intake")({
  calories: Schema.Finite,
  protein: Schema.Finite,
  carbohydrates: Schema.Finite,
  fat: Schema.Finite,
  fibre: Schema.Finite,
}) {}

export const intakeOf = (amount: number, values: NutritionValues): Intake => {
  const share = amount / PER_100;

  return new Intake({
    calories: Math.round(values.calories * share),
    protein: toTenths(values.protein * share),
    carbohydrates: toTenths(values.carbohydrates * share),
    fat: toTenths(values.fat * share),
    fibre: toTenths((values.fibre ?? 0) * share),
  });
};

type IntakeField = "calories" | "protein" | "carbohydrates" | "fat" | "fibre";

const sum = (intakes: ReadonlyArray<Intake>, field: IntakeField) =>
  intakes.reduce((total, intake) => total + intake[field], 0);

export const addIntakes = (intakes: ReadonlyArray<Intake>): Intake =>
  new Intake({
    calories: Math.round(sum(intakes, "calories")),
    protein: toTenths(sum(intakes, "protein")),
    carbohydrates: toTenths(sum(intakes, "carbohydrates")),
    fat: toTenths(sum(intakes, "fat")),
    fibre: toTenths(sum(intakes, "fibre")),
  });
