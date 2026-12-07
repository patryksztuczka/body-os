import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { AddFoodSheet } from "./add-food-sheet.tsx";
import { ServingScreen } from "./serving-screen.tsx";

export const AddFoodStack = createNativeStackNavigator({
  screenOptions: { headerShown: false },
  screens: {
    FoodAddSheet: AddFoodSheet,
    FoodServing: ServingScreen,
  },
});
