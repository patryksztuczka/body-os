import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { ExerciseDetailScreen } from "../components/exercise-detail-screen.tsx";
import { TrainingScreen } from "../components/training-screen.tsx";
import { WorkoutDraftReviewScreen } from "../components/workout-draft-review-screen.tsx";

export const Training = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: {
      Training: TrainingScreen,
      ExerciseDetail: ExerciseDetailScreen,
      WorkoutDraftReview: WorkoutDraftReviewScreen,
    },
  }),
);
