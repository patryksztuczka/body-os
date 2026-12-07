export { NutritionClient, NutritionHttpClientLayer } from "./nutrition-client.ts";

export type {
  FavouriteChange,
  FoodEntryUpdate,
  MealTime,
  NutritionClientApi,
  NutritionClientError,
  NutritionGoalChange,
} from "./nutrition-client.ts";

export { NutritionUnavailableError } from "./nutrition-client.errors.ts";

export {
  catalogProduct,
  closeFoodDay,
  deleteFoodEntryAfterUndoWindow,
  favourites,
  foodDay,
  foodEntryDeletions,
  nutritionReactivity,
  reopenFoodDay,
  setFavourite,
  setMealTime,
  setNutritionGoal,
  undoFoodEntryDeletion,
  updateFoodEntry,
} from "./nutrition.atoms.ts";

export type { FoodEntryDeletion } from "./nutrition.atoms.ts";
