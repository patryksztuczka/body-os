import type { Meal } from "@body-os/domain/nutrition/meal";
import type { Day } from "@body-os/domain/telemetry/day";
import { createContext, useContext } from "react";

export type MealTarget = { readonly day: Day; readonly meal: Meal };

export type FoodFlows = {
  readonly addFood: (target: MealTarget) => void;
  readonly saveMealAsRecipe: (target: MealTarget) => void;
  readonly openExpenditure: (day: Day) => void;
  readonly setGoal: () => void;
};

const notYetBuilt = () => undefined;

export const unbuiltFoodFlows: FoodFlows = {
  addFood: notYetBuilt,
  saveMealAsRecipe: notYetBuilt,
  openExpenditure: notYetBuilt,
  setGoal: notYetBuilt,
};

const FoodFlowsContext = createContext<FoodFlows>(unbuiltFoodFlows);

export const FoodFlowsProvider = FoodFlowsContext.Provider;

export const useFoodFlows = () => useContext(FoodFlowsContext);
