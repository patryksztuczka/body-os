export { NutritionClient, NutritionHttpClientLayer } from "./nutrition-client.ts";

export type {
  FavouriteChange,
  FoodEntryUpdate,
  MealTime,
  NewServing,
  NutritionClientApi,
  NutritionClientError,
  NutritionGoalChange,
  PersonalProductUpdate,
} from "./nutrition-client.ts";

export { NutritionUnavailableError } from "./nutrition-client.errors.ts";

export {
  addServing,
  catalogProduct,
  closeFoodDay,
  createPersonalProduct,
  deleteFoodEntry,
  deleteFoodEntryAfterUndoWindow,
  deletePersonalProduct,
  favourites,
  findProductByBarcode,
  foodDay,
  foodEntryDeletions,
  foodSearch,
  logFood,
  nutritionReactivity,
  recentFoods,
  recipes,
  reopenFoodDay,
  setFavourite,
  setMealTime,
  setNutritionGoal,
  undoFoodEntryDeletion,
  updateFoodEntry,
  updatePersonalProduct,
} from "./nutrition.atoms.ts";

export type { FoodEntryDeletion, FoodToLog } from "./nutrition.atoms.ts";
