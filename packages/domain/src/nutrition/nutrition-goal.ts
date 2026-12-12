import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { KCAL_PER_GRAM } from "./consistency-check.ts";

export const GOAL_CALORIES_MIN = 1000;

export const GOAL_CALORIES_MAX = 6000;

export const PROTEIN_PER_KILOGRAM_MIN = 0.8;

export const PROTEIN_PER_KILOGRAM_MAX = 3;

export const REFERENCE_WEIGHT_MIN = 30;

export const REFERENCE_WEIGHT_MAX = 300;

export const FAT_PER_KILOGRAM = 0.9;

export const FIBRE_TARGET = 30;

export const TARGET_STEP = 5;

export const GoalCalories = Schema.Int.check(
  Schema.isBetween({ minimum: GOAL_CALORIES_MIN, maximum: GOAL_CALORIES_MAX }),
);

export const ProteinPerKilogram = Schema.Finite.check(
  Schema.isBetween({ minimum: PROTEIN_PER_KILOGRAM_MIN, maximum: PROTEIN_PER_KILOGRAM_MAX }),
);

export const ReferenceWeight = Schema.Finite.check(
  Schema.isBetween({ minimum: REFERENCE_WEIGHT_MIN, maximum: REFERENCE_WEIGHT_MAX }),
);

export const Pace = Schema.Literals([0, -0.25, -0.5]);

export type Pace = typeof Pace.Type;

export const GoalEffective = Schema.Literals(["today", "tomorrow"]);

export type GoalEffective = typeof GoalEffective.Type;

export class DerivedTargets extends Schema.Class<DerivedTargets, { readonly brand: unique symbol }>(
  "DerivedTargets",
)({
  protein: Schema.Finite,
  fat: Schema.Finite,
  carbohydrates: Schema.Finite,
  fibre: Schema.Finite,
}) {}

export const NewNutritionGoal = Schema.Struct({
  calories: GoalCalories,
  proteinPerKilogram: ProteinPerKilogram,
  referenceWeight: ReferenceWeight,
  pace: Schema.optional(Schema.NullOr(Pace)),
  effective: Schema.optional(GoalEffective),
});

export type NewNutritionGoal = typeof NewNutritionGoal.Type;

const toTargetStep = (grams: number) => Math.round(grams / TARGET_STEP) * TARGET_STEP;

export const derivedTargets = ({
  calories,
  proteinPerKilogram,
  referenceWeight,
}: Pick<NewNutritionGoal, "calories" | "proteinPerKilogram" | "referenceWeight">) => {
  const protein = toTargetStep(proteinPerKilogram * referenceWeight);
  const fat = toTargetStep(FAT_PER_KILOGRAM * referenceWeight);
  const carbohydrateCalories = calories - protein * KCAL_PER_GRAM.protein - fat * KCAL_PER_GRAM.fat;

  return new DerivedTargets({
    protein,
    fat,
    carbohydrates: Math.max(0, toTargetStep(carbohydrateCalories / KCAL_PER_GRAM.carbohydrates)),
    fibre: FIBRE_TARGET,
  });
};

export class NutritionGoal extends Schema.Class<NutritionGoal, { readonly brand: unique symbol }>(
  "NutritionGoal",
)({
  calories: GoalCalories,
  proteinPerKilogram: ProteinPerKilogram,
  referenceWeight: ReferenceWeight,
  pace: Schema.NullOr(Pace),
  appliesFrom: Day,
  setAt: Schema.DateTimeUtcFromString,
  targets: DerivedTargets,
}) {}

export const goalInForce = (goals: ReadonlyArray<NutritionGoal>, day: Day): NutritionGoal | null =>
  goals.reduce<NutritionGoal | null>(
    (inForce, goal) =>
      goal.appliesFrom <= day && (inForce === null || goal.appliesFrom > inForce.appliesFrom)
        ? goal
        : inForce,
    null,
  );
