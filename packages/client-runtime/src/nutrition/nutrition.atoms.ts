import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import type { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, Duration, Effect } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { clientRuntime } from "../atom-runtime/index.ts";
import { NutritionClient } from "./nutrition-client.ts";
import type {
  FavouriteChange,
  FoodEntryUpdate,
  MealTime,
  NutritionGoalChange,
} from "./nutrition-client.ts";

export const nutritionReactivity = ["nutrition"] as const;

const favouriteKeys = ["nutrition-favourites"];

const UNDO_SECONDS = 5;

export const foodDay = Atom.family((day: Day) =>
  clientRuntime
    .atom(NutritionClient.use((client) => client.getFoodDay(day)))
    .pipe(Atom.withReactivity(nutritionReactivity)),
);

export const favourites = clientRuntime
  .atom(NutritionClient.use((client) => client.listFavourites))
  .pipe(Atom.withReactivity(favouriteKeys));

export const catalogProduct = Atom.family((barcode: Barcode) =>
  clientRuntime.atom(NutritionClient.use((client) => client.findProductByBarcode(barcode))),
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
