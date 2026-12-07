import { useAtomSet } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { ReactNode } from "react";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { addFoodSession, searchText, sessionFor } from "../add-food-session.ts";
import { FoodFlowsProvider, unbuiltFoodFlows } from "../food-flows.ts";
import type { FoodFlows } from "../food-flows.ts";
import { mealTargetOf } from "../food-target.ts";

export const NutritionFlows = ({ children }: { readonly children: ReactNode }) => {
  const navigation = useNavigation();
  const setSession = useAtomSet(addFoodSession);
  const setSearch = useAtomSet(searchText);

  const flows: FoodFlows = {
    ...unbuiltFoodFlows,
    addFood: (target) => {
      setSession(sessionFor(mealTargetOf(target)));
      setSearch("");
      navigation.navigate("FoodAdd", { screen: "FoodAddSheet" });
    },
    openExpenditure: (day) => navigation.navigate("FoodExpenditure", { day }),
    setGoal: () =>
      navigation.navigate("FoodExpenditure", { day: dayOf(localNow()), editGoal: true }),
  };

  return <FoodFlowsProvider value={flows}>{children}</FoodFlowsProvider>;
};
