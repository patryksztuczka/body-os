import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { ActiveWorkoutScreen } from "../components/active-workout-screen.tsx";
import { ExerciseDetailScreen } from "../components/exercise-detail-screen.tsx";
import { StrengthSessionDetailScreen } from "../components/strength-session-detail-screen.tsx";
import { TrainingScreen } from "../components/training-screen.tsx";
import { WorkoutDraftReviewScreen } from "../components/workout-draft-review-screen.tsx";

export const Training = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: {
      Training: TrainingScreen,
      ActiveWorkout: ActiveWorkoutScreen,
      ExerciseDetail: ExerciseDetailScreen,
      WorkoutDraftReview: WorkoutDraftReviewScreen,
      StrengthSessionDetail: StrengthSessionDetailScreen,
    },
  }),
);
