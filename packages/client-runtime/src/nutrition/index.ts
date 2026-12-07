export { NutritionClient, NutritionHttpClientLayer } from "./nutrition-client.ts";

export type {
  FavouriteChange,
  FoodEntryUpdate,
  MealRecipe,
  MealTime,
  NewServing,
  NutritionClientApi,
  NutritionClientError,
  NutritionGoalChange,
  PersonalProductUpdate,
  RecipeUpdate,
} from "./nutrition-client.ts";

export { NutritionUnavailableError } from "./nutrition-client.errors.ts";

export {
  addServing,
  catalogProduct,
  closeFoodDay,
  createPersonalProduct,
  createRecipe,
  createRecipeFromMeal,
  deleteFoodEntry,
  deleteFoodEntryAfterUndoWindow,
  deletePersonalProduct,
  deleteRecipe,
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
  updateRecipe,
} from "./nutrition.atoms.ts";

export type { FoodEntryDeletion, FoodToLog } from "./nutrition.atoms.ts";
