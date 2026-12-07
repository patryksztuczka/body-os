import { useNavigation } from "@react-navigation/native";
import type { ReactNode } from "react";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { FoodFlowsProvider, unbuiltFoodFlows } from "../food-flows.ts";

export const FoodFlowsLayout = ({ children }: { readonly children: ReactNode }) => {
  const navigation = useNavigation();

  return (
    <FoodFlowsProvider
      value={{
        ...unbuiltFoodFlows,
        openExpenditure: (day) => navigation.navigate("FoodExpenditure", { day }),
        setGoal: () =>
          navigation.navigate("FoodExpenditure", { day: dayOf(localNow()), editGoal: true }),
      }}
    >
      {children}
    </FoodFlowsProvider>
  );
};
