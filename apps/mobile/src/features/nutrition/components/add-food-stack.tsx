import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { AddFoodSheet } from "./add-food-sheet.tsx";
import { BarcodeScannerScreen } from "./barcode-scanner-screen.tsx";
import { LabelScannerScreen } from "./label-scanner-screen.tsx";
import { ProductFormScreen } from "./product-form-screen.tsx";
import { RecipeScreen } from "./recipe-screen.tsx";
import { ServingScreen } from "./serving-screen.tsx";

export const AddFoodStack = createNativeStackNavigator({
  screenOptions: { headerShown: false },
  screens: {
    FoodAddSheet: AddFoodSheet,
    FoodServing: ServingScreen,
    FoodScanner: {
      screen: BarcodeScannerScreen,
      options: {
        presentation: "fullScreenModal",
        animation: "slide_from_bottom",
        statusBarStyle: "light",
      },
    },
    FoodLabelScanner: {
      screen: LabelScannerScreen,
      options: {
        presentation: "fullScreenModal",
        animation: "slide_from_bottom",
        statusBarStyle: "light",
      },
    },
    FoodProduct: {
      screen: ProductFormScreen,
      options: { presentation: "modal" },
    },
    FoodRecipe: RecipeScreen,
    FoodIngredient: AddFoodSheet,
  },
});
