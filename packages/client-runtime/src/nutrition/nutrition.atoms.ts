import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { NewFoodEntry } from "@body-os/domain/nutrition/food-entry";
import type { RecipeId } from "@body-os/domain/nutrition/food-reference";
import { FoodSearch } from "@body-os/domain/nutrition/food-search";
import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import type {
  NewPersonalProduct,
  PersonalProductId,
} from "@body-os/domain/nutrition/personal-product";
import type { RecipeDetails } from "@body-os/domain/nutrition/recipe";
import type { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, Duration, Effect, Option, Random, Stream } from "effect";
import { Atom, AtomRegistry, Reactivity } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { FoodJournal, REACHABLE } from "./food-journal.ts";
import type { FoodJournalApi } from "./food-journal.ts";
import { NutritionClient } from "./nutrition-client.ts";
import type {
  FavouriteChange,
  FoodEntryUpdate,
  MealRecipe,
  MealTime,
  NewServing,
  NutritionGoalChange,
  PersonalProductUpdate,
  RecipeUpdate,
} from "./nutrition-client.ts";

export const nutritionReactivity = ["nutrition"] as const;

const favouriteKeys = ["nutrition-favourites"];

const recipeKeys = ["nutrition-recipes"];

const productKeys = ["nutrition-products"];

const personalProductKeys = [...nutritionReactivity, ...favouriteKeys, ...productKeys];

export type FoodToLog = Omit<NewFoodEntry, "id">;

const UNDO_SECONDS = 5;

export const foodDay = Atom.family((day: Day) =>
  clientRuntime
    .atom(NutritionClient.use((client) => client.getFoodDay(day)))
    .pipe(Atom.withReactivity(nutritionReactivity)),
);

export const favourites = clientRuntime
  .atom(NutritionClient.use((client) => client.listFavourites))
  .pipe(Atom.withReactivity(favouriteKeys));

export const recentFoods = clientRuntime
  .atom(NutritionClient.use((client) => client.listRecentFoods))
  .pipe(Atom.withReactivity(nutritionReactivity));

export const recipes = clientRuntime
  .atom(NutritionClient.use((client) => client.listRecipes))
  .pipe(Atom.withReactivity(recipeKeys));

export const foodSearch = Atom.family((query: SearchQuery) =>
  clientRuntime
    .atom(NutritionClient.use((client) => client.searchProducts(query)))
    .pipe(Atom.withReactivity(productKeys)),
);

const withJournal = <A, E, R>(
  use: (journal: FoodJournalApi) => Effect.Effect<A, E, R>,
  otherwise: Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(
    Effect.serviceOption(FoodJournal),
    Option.match({ onNone: () => otherwise, onSome: use }),
  );

export const foodJournalStatus = clientRuntime.atom(
  Stream.unwrap(
    withJournal(
      (journal) => Effect.succeed(journal.status),
      Effect.succeed(Stream.make(REACHABLE)),
    ),
  ),
);

export const foodJournalSync = clientRuntime
  .atom(
    withJournal(
      (journal) => journal.sync(Reactivity.invalidate(nutritionReactivity)),
      Effect.never,
    ),
  )
  .pipe(Atom.keepAlive);

export const foodDaySavedAt = Atom.family((day: Day) =>
  clientRuntime
    .atom(withJournal((journal) => journal.savedAt(day), Effect.succeed(null)))
    .pipe(Atom.withReactivity(nutritionReactivity)),
);

export const ownFoodSearch = Atom.family((query: SearchQuery) =>
  clientRuntime
    .atom(
      withJournal(
        (journal) => journal.searchOwnFoods(query),
        Effect.succeed(new FoodSearch({ query, sections: [] })),
      ),
    )
    .pipe(Atom.withReactivity([...nutritionReactivity, ...productKeys, ...recipeKeys])),
);

export const dismissRejectedWrites = clientRuntime.fn(() =>
  withJournal((journal) => journal.dismissRejected, Effect.void),
);

export const catalogProduct = Atom.family((barcode: Barcode) =>
  clientRuntime
    .atom(NutritionClient.use((client) => client.findProductByBarcode(barcode)))
    .pipe(Atom.withReactivity(productKeys)),
);

export const findProductByBarcode = clientRuntime.fn((barcode: Barcode) =>
  NutritionClient.use((client) => client.findProductByBarcode(barcode)),
);

export const createPersonalProduct = clientRuntime.fn(
  (product: NewPersonalProduct) =>
    NutritionClient.use((client) => client.createPersonalProduct(product)),
  { reactivityKeys: personalProductKeys },
);

export const updatePersonalProduct = clientRuntime.fn(
  (update: PersonalProductUpdate) =>
    NutritionClient.use((client) => client.updatePersonalProduct(update)),
  { reactivityKeys: personalProductKeys },
);

export const deletePersonalProduct = clientRuntime.fn(
  (id: PersonalProductId) => NutritionClient.use((client) => client.deletePersonalProduct(id)),
  { reactivityKeys: personalProductKeys },
);

const hexDigits = (count: number) =>
  Effect.map(
    Effect.forEach(
      Arr.makeBy(count, () => 15),
      (highest) => Random.nextIntBetween(0, highest),
    ),
    (digits) => digits.map((digit) => digit.toString(16)).join(""),
  );

const UUID_VARIANT_DIGITS = ["8", "9", "a", "b"] as const;

const newFoodEntryId = Effect.gen(function* () {
  const variant = yield* Random.choice(UUID_VARIANT_DIGITS);

  const [first, second, third, fourth, fifth] = yield* Effect.all([
    hexDigits(8),
    hexDigits(4),
    hexDigits(3),
    hexDigits(3),
    hexDigits(12),
  ]);

  return FoodEntryId.make(`${first}-${second}-4${third}-${variant}${fourth}-${fifth}`);
});

export const logFood = clientRuntime.fn(
  Effect.fnUntraced(function* ([first, ...rest]: readonly [FoodToLog, ...Array<FoodToLog>]) {
    const withId = (food: FoodToLog) => Effect.map(newFoodEntryId, (id) => ({ ...food, id }));
    const head = yield* withId(first);
    const tail = yield* Effect.forEach(rest, withId);

    return yield* NutritionClient.use((client) => client.logFood([head, ...tail]));
  }),
  { reactivityKeys: nutritionReactivity },
);

export const deleteFoodEntry = clientRuntime.fn(
  (id: FoodEntryId) => NutritionClient.use((client) => client.deleteFoodEntry(id)),
  { reactivityKeys: nutritionReactivity },
);

export const addServing = clientRuntime.fn(
  (serving: NewServing) => NutritionClient.use((client) => client.addServing(serving)),
  { reactivityKeys: [...nutritionReactivity, ...productKeys] },
);

export const updateFoodEntry = clientRuntime.fn(
  (update: FoodEntryUpdate) => NutritionClient.use((client) => client.updateFoodEntry(update)),
  { reactivityKeys: nutritionReactivity },
);

export const setMealTime = clientRuntime.fn(
  (time: MealTime) => NutritionClient.use((client) => client.setMealTime(time)),
  { reactivityKeys: nutritionReactivity },
);

export const closeFoodDay = clientRuntime.fn(
  (day: Day) => NutritionClient.use((client) => client.closeFoodDay(day)),
  { reactivityKeys: nutritionReactivity },
);

export const reopenFoodDay = clientRuntime.fn(
  (day: Day) => NutritionClient.use((client) => client.reopenFoodDay(day)),
  { reactivityKeys: nutritionReactivity },
);

export const setNutritionGoal = clientRuntime.fn(
  (change: NutritionGoalChange) => NutritionClient.use((client) => client.setNutritionGoal(change)),
  { reactivityKeys: nutritionReactivity },
);

export const setFavourite = clientRuntime.fn(
  (change: FavouriteChange) => NutritionClient.use((client) => client.setFavourite(change)),
  { reactivityKeys: favouriteKeys },
);

const recipeChangeKeys = [...recipeKeys, ...favouriteKeys, ...nutritionReactivity];

export const createRecipe = clientRuntime.fn(
  (details: RecipeDetails) => NutritionClient.use((client) => client.createRecipe(details)),
  { reactivityKeys: recipeKeys },
);

export const createRecipeFromMeal = clientRuntime.fn(
  (meal: MealRecipe) => NutritionClient.use((client) => client.createRecipeFromMeal(meal)),
  { reactivityKeys: recipeKeys },
);

export const updateRecipe = clientRuntime.fn(
  (update: RecipeUpdate) => NutritionClient.use((client) => client.updateRecipe(update)),
  { reactivityKeys: recipeChangeKeys },
);

export const deleteRecipe = clientRuntime.fn(
  (id: RecipeId) => NutritionClient.use((client) => client.deleteRecipe(id)),
  { reactivityKeys: recipeChangeKeys },
);

export type FoodEntryDeletion = {
  readonly entry: FoodDayEntry;
  readonly secondsLeft: number;
  readonly sent: boolean;
};

export const foodEntryDeletions = Atom.make<ReadonlyArray<FoodEntryDeletion>>([]).pipe(
  Atom.keepAlive,
);

const withoutDeletionOf = (deletions: ReadonlyArray<FoodEntryDeletion>, id: FoodEntryId) =>
  deletions.filter((deletion) => deletion.entry.id !== id);

const isAwaiting = (deletions: ReadonlyArray<FoodEntryDeletion>, id: FoodEntryId) =>
  deletions.some((deletion) => deletion.entry.id === id && !deletion.sent);

export const undoFoodEntryDeletion = (
  deletions: ReadonlyArray<FoodEntryDeletion>,
  id: FoodEntryId,
): ReadonlyArray<FoodEntryDeletion> =>
  isAwaiting(deletions, id) ? withoutDeletionOf(deletions, id) : deletions;

export const deleteFoodEntryAfterUndoWindow = clientRuntime
  .fn(
    Effect.fnUntraced(function* (entry: FoodDayEntry) {
      const registry = yield* AtomRegistry.AtomRegistry;

      const mark = (secondsLeft: number) =>
        registry.update(foodEntryDeletions, (deletions) => {
          const next = { entry, secondsLeft, sent: secondsLeft === 0 };

          return deletions.some((deletion) => deletion.entry.id === entry.id)
            ? deletions.map((deletion) => (deletion.entry.id === entry.id ? next : deletion))
            : [...deletions, next];
        });

      mark(UNDO_SECONDS);

      for (const secondsLeft of Arr.makeBy(UNDO_SECONDS, (index) => UNDO_SECONDS - 1 - index)) {
        yield* Effect.sleep(Duration.seconds(1));

        if (!isAwaiting(registry.get(foodEntryDeletions), entry.id)) return;

        mark(secondsLeft);
      }

      yield* NutritionClient.use((client) => client.deleteFoodEntry(entry.id)).pipe(
        Effect.tapError(() =>
          Effect.sync(() =>
            registry.update(foodEntryDeletions, (deletions) =>
              withoutDeletionOf(deletions, entry.id),
            ),
          ),
        ),
      );
    }),
    { concurrent: true, reactivityKeys: nutritionReactivity },
  )
  .pipe(Atom.keepAlive);
