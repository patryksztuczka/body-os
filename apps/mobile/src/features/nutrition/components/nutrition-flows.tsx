import { Product } from "@body-os/domain/nutrition/product";
import { RegistryContext, useAtomSet } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { useContext } from "react";
import type { ReactNode } from "react";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { addFoodSession, productForm, searchText, sessionFor } from "../add-food-session.ts";
import { FoodFlowsProvider, unbuiltFoodFlows } from "../food-flows.ts";
import type { FoodFlows } from "../food-flows.ts";
import { mealTargetOf } from "../food-target.ts";
import { ProductFormStart } from "../product-draft.ts";
import { draftOfMeal, recipeDraft } from "../recipe-draft.ts";

export const NutritionFlows = ({ children }: { readonly children: ReactNode }) => {
  const navigation = useNavigation();
  const registry = useContext(RegistryContext);
  const setSession = useAtomSet(addFoodSession);
  const setSearch = useAtomSet(searchText);
  const setProductForm = useAtomSet(productForm);

  const openProductForm = (start: ProductFormStart) => {
    setProductForm(start);
    navigation.navigate("FoodAdd", { screen: "FoodProduct" });
  };

  const setRecipeDraft = useAtomSet(recipeDraft);

  const flows: FoodFlows = {
    ...unbuiltFoodFlows,
    addFood: (target) => {
      setSession(sessionFor(mealTargetOf(target)));
      setSearch("");
      navigation.navigate("FoodAdd", { screen: "FoodAddSheet" });
    },
    saveMealAsRecipe: (target, entries) => {
      setRecipeDraft(draftOfMeal(target, entries));
      navigation.navigate("FoodAdd", { screen: "FoodRecipe" });
    },
    openExpenditure: (day) => navigation.navigate("FoodExpenditure", { day }),
    setGoal: () =>
      navigation.navigate("FoodExpenditure", { day: dayOf(localNow()), editGoal: true }),
    scanBarcode: () => navigation.navigate("FoodAdd", { screen: "FoodScanner" }),
    scanLabel: (from) =>
      navigation.navigate("FoodAdd", {
        screen: "FoodLabelScanner",
        params: { barcode: from?.barcode ?? null, scanned: from?.scanned ?? false },
      }),
    createProduct: () =>
      openProductForm(
        ProductFormStart.New({
          name: registry.get(searchText).trim(),
          barcode: null,
          scanned: false,
          label: null,
        }),
      ),
    correctProduct: (product) =>
      openProductForm(
        Product.match(product, {
          CatalogProduct: (catalog) => ProductFormStart.Correct({ product: catalog }),
          PersonalProduct: (personal) => ProductFormStart.Edit({ product: personal }),
        }),
      ),
  };

  return <FoodFlowsProvider value={flows}>{children}</FoodFlowsProvider>;
};
