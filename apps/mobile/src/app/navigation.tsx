import { createStaticNavigation } from "@react-navigation/native";
import type { StaticParamList } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { SignInScreen, useIsSignedIn, useIsSignedOut } from "../features/auth/index.ts";
import { CircumferencesHistoryScreen } from "../features/body/index.ts";
import {
  AddFoodStack,
  ExpenditureScreen,
  FoodEntryScreen,
  MealScreen,
  NutritionFlows,
} from "../features/nutrition/index.ts";
import { MetricHistoryScreen } from "../features/today/index.ts";
import {
  ActiveWorkoutScreen,
  ExerciseDetailScreen,
  StrengthSessionDetailScreen,
  WorkoutDraftReviewScreen,
} from "../features/training/index.ts";
import { AccountStack } from "./account-stack.tsx";
import { SessionAtoms } from "./session-atoms.tsx";
import { SignedInTabs } from "./signed-in-tabs.tsx";

export const RootStack = createNativeStackNavigator({
  screenOptions: { statusBarStyle: "light" },
  layout: ({ children }) => (
    <SessionAtoms>
      <NutritionFlows>{children}</NutritionFlows>
    </SessionAtoms>
  ),
  screens: {
    SignIn: {
      if: useIsSignedOut,
      screen: SignInScreen,
      options: { headerShown: false },
    },
    Main: {
      if: useIsSignedIn,
      screen: SignedInTabs,
      options: { headerShown: false },
    },
    Account: {
      if: useIsSignedIn,
      screen: AccountStack,
      options: { headerShown: false, presentation: "modal" },
    },
    FoodMeal: {
      if: useIsSignedIn,
      screen: MealScreen,
      options: { headerShown: false },
    },
    FoodEntry: {
      if: useIsSignedIn,
      screen: FoodEntryScreen,
      options: { headerShown: false },
    },
    FoodExpenditure: {
      if: useIsSignedIn,
      screen: ExpenditureScreen,
      options: { headerShown: false },
    },
    FoodAdd: {
      if: useIsSignedIn,
      screen: AddFoodStack,
      options: { headerShown: false, presentation: "modal" },
    },
    MetricHistory: {
      if: useIsSignedIn,
      screen: MetricHistoryScreen,
      options: { headerShown: false },
    },
    CircumferencesHistory: {
      if: useIsSignedIn,
      screen: CircumferencesHistoryScreen,
      options: { headerShown: false },
    },
    ActiveWorkout: {
      if: useIsSignedIn,
      screen: ActiveWorkoutScreen,
      options: { headerShown: false },
    },
    ExerciseDetail: {
      if: useIsSignedIn,
      screen: ExerciseDetailScreen,
      options: { headerShown: false },
    },
    WorkoutDraftReview: {
      if: useIsSignedIn,
      screen: WorkoutDraftReviewScreen,
      options: { headerShown: false },
    },
    StrengthSessionDetail: {
      if: useIsSignedIn,
      screen: StrengthSessionDetailScreen,
      options: { headerShown: false },
    },
  },
});

type RootStackParamList = StaticParamList<typeof RootStack>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

export const Navigation = createStaticNavigation(RootStack);
