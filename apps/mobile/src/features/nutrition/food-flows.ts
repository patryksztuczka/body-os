import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { Meal } from "@body-os/domain/nutrition/meal";
import type { Product } from "@body-os/domain/nutrition/product";
import type { Day } from "@body-os/domain/telemetry/day";
import { createContext, useContext } from "react";

export type MealTarget = { readonly day: Day; readonly meal: Meal };

export type LabelBarcode = { readonly barcode: Barcode; readonly scanned: boolean };

export type FoodFlows = {
  readonly addFood: (target: MealTarget) => void;
  readonly saveMealAsRecipe: (target: MealTarget, entries: ReadonlyArray<FoodDayEntry>) => void;
  readonly openExpenditure: (day: Day) => void;
  readonly setGoal: () => void;
  readonly scanBarcode: () => void;
  readonly scanLabel: (from?: LabelBarcode) => void;
  readonly createProduct: () => void;
  readonly correctProduct: (product: Product) => void;
};

const notYetBuilt = () => undefined;

export const unbuiltFoodFlows: FoodFlows = {
  addFood: notYetBuilt,
  saveMealAsRecipe: notYetBuilt,
  openExpenditure: notYetBuilt,
  setGoal: notYetBuilt,
  scanBarcode: notYetBuilt,
  scanLabel: notYetBuilt,
  createProduct: notYetBuilt,
  correctProduct: notYetBuilt,
};

const FoodFlowsContext = createContext<FoodFlows>(unbuiltFoodFlows);

export const FoodFlowsProvider = FoodFlowsContext.Provider;

export const useFoodFlows = () => useContext(FoodFlowsContext);
