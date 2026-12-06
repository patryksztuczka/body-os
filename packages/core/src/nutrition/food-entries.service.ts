import type { UserId } from "@body-os/domain/identity/user";
import { dayOfEatenAt, FoodEntry, foodEntryFields } from "@body-os/domain/nutrition/food-entry";
import type {
  FoodEntryChanges,
  FoodEntryId,
  NewFoodEntry,
} from "@body-os/domain/nutrition/food-entry";
import { defaultMeal } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import {
  EatenAtOutsideDayError,
  FoodDayClosedError,
  FoodEntryNotFoundError,
  MealNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import { referenceOf } from "@body-os/domain/nutrition/product";
import type { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, Context, DateTime, Effect, Layer, Option, Order } from "effect";

import { DayClosureStore } from "./day-closure.store.ts";
import { FoodEntryStore } from "./food-entry.store.ts";
import type { NutritionStorageError } from "./nutrition.errors.ts";
import { ProductsService } from "./products.service.ts";
import type { ProductLookupError, ProductsStorageError } from "./products.service.ts";

export interface FoodEntriesServiceApi {
  readonly log: (
    userId: UserId,
    entries: Arr.NonEmptyReadonlyArray<NewFoodEntry>,
  ) => Effect.Effect<
    ReadonlyArray<FoodEntry>,
    FoodDayClosedError | ProductLookupError | ProductsStorageError
  >;
  readonly update: (
    userId: UserId,
    id: FoodEntryId,
    changes: FoodEntryChanges,
  ) => Effect.Effect<
    FoodEntry,
    FoodEntryNotFoundError | FoodDayClosedError | NutritionStorageError
  >;
  readonly remove: (
    userId: UserId,
    id: FoodEntryId,
  ) => Effect.Effect<void, FoodDayClosedError | NutritionStorageError>;
  readonly setMealTime: (
    userId: UserId,
    day: Day,
    meal: Meal,
    eatenAt: DateTime.Zoned,
  ) => Effect.Effect<
    ReadonlyArray<FoodEntry>,
    MealNotFoundError | EatenAtOutsideDayError | FoodDayClosedError | NutritionStorageError
  >;
}

const byEatenAt = Order.mapInput(DateTime.Order, (entry: FoodEntry) => entry.eatenAt);

export class FoodEntriesService extends Context.Service<
  FoodEntriesService,
  FoodEntriesServiceApi
>()("body-os/core/nutrition/FoodEntriesService", {
  make: Effect.gen(function* () {
    const entries = yield* FoodEntryStore;
    const closures = yield* DayClosureStore;
    const products = yield* ProductsService;

    const requireOpen = Effect.fn("FoodEntriesService.requireOpen")(function* (
      userId: UserId,
      days: Arr.NonEmptyReadonlyArray<Day>,
    ) {
      const sorted = Arr.sort(days, Order.String);

      const closed = yield* closures.listBetween(userId, sorted[0], Arr.lastNonEmpty(sorted));
      const first = closed.find(({ day }) => days.includes(day));

      if (first !== undefined) {
        return yield* new FoodDayClosedError({ day: first.day });
      }
    });

    const entryOf = Effect.fn("FoodEntriesService.entryOf")(function* (
      userId: UserId,
      input: NewFoodEntry,
      eatenAt: DateTime.Zoned,
    ) {
      const product = yield* products.find(userId, input.food);

      return new FoodEntry({
        id: input.id,
        day: dayOfEatenAt(eatenAt),
        meal: input.meal ?? defaultMeal(eatenAt),
        eatenAt,
        food: referenceOf(product),
        name: product.name,
        brand: product.brand,
        amount: input.amount,
        serving: input.serving ?? null,
        nutritionBasis: product.nutritionBasis,
        nutritionValues: product.nutritionValues,
      });
    });

    const log = Effect.fn("FoodEntriesService.log")(function* (
      userId: UserId,
      inputs: Arr.NonEmptyReadonlyArray<NewFoodEntry>,
    ) {
      const ids = inputs.map(({ id }) => id);
      const stored = new Set((yield* entries.findByIds(userId, ids)).map(({ id }) => id));
      const fresh = inputs.filter(({ id }) => !stored.has(id));

      if (Arr.isReadonlyArrayNonEmpty(fresh)) {
        const loggedAt = yield* DateTime.now;

        const placed = Arr.map(fresh, (input) => ({
          input,
          eatenAt: input.eatenAt ?? DateTime.setZoneOffset(loggedAt, 0),
        }));

        yield* requireOpen(
          userId,
          Arr.map(placed, ({ eatenAt }) => dayOfEatenAt(eatenAt)),
        );

        const created = yield* Effect.forEach(placed, ({ input, eatenAt }) =>
          entryOf(userId, input, eatenAt),
        );

        yield* entries.insert(userId, created, loggedAt);
      }

      const logged = yield* entries.findByIds(userId, ids);

      return ids.flatMap((id) => logged.filter((entry) => entry.id === id));
    });

    const findEntry = Effect.fn("FoodEntriesService.findEntry")(function* (
      userId: UserId,
      id: FoodEntryId,
    ) {
      return Arr.head(yield* entries.findByIds(userId, [id]));
    });

    const update = Effect.fn("FoodEntriesService.update")(function* (
      userId: UserId,
      id: FoodEntryId,
      changes: FoodEntryChanges,
    ) {
      const found = yield* findEntry(userId, id);

      if (Option.isNone(found)) {
        return yield* new FoodEntryNotFoundError({ id });
      }

      const entry = found.value;
      const eatenAt = changes.eatenAt ?? entry.eatenAt;

      const changed = new FoodEntry({
        ...foodEntryFields(entry),
        day: dayOfEatenAt(eatenAt),
        meal: changes.meal ?? entry.meal,
        eatenAt,
        amount: changes.amount ?? entry.amount,
        serving: changes.amount === undefined ? entry.serving : (changes.serving ?? null),
      });

      yield* requireOpen(userId, [entry.day, changed.day]);
      yield* entries.update(userId, [changed], yield* DateTime.now);

      return changed;
    });

    const remove = Effect.fn("FoodEntriesService.remove")(function* (
      userId: UserId,
      id: FoodEntryId,
    ) {
      const found = yield* findEntry(userId, id);

      if (Option.isNone(found)) {
        return;
      }

      yield* requireOpen(userId, [found.value.day]);
      yield* entries.remove(userId, id);
    });

    const setMealTime = Effect.fn("FoodEntriesService.setMealTime")(function* (
      userId: UserId,
      day: Day,
      meal: Meal,
      eatenAt: DateTime.Zoned,
    ) {
      if (dayOfEatenAt(eatenAt) !== day) {
        return yield* new EatenAtOutsideDayError({ day, eatenAt });
      }

      const mealEntries = Arr.sort(
        (yield* entries.listBetween(userId, day, day)).filter((entry) => entry.meal === meal),
        byEatenAt,
      );

      const first = mealEntries[0];

      if (first === undefined) {
        return yield* new MealNotFoundError({ day, meal });
      }

      yield* requireOpen(userId, [day]);

      const shift = eatenAt.epochMilliseconds - first.eatenAt.epochMilliseconds;

      const moved = mealEntries.map(
        (entry) =>
          new FoodEntry({
            ...foodEntryFields(entry),
            eatenAt: DateTime.makeZonedUnsafe(entry.eatenAt.epochMilliseconds + shift, {
              timeZone: eatenAt.zone,
            }),
          }),
      );

      const outside = moved.find((entry) => dayOfEatenAt(entry.eatenAt) !== day);

      if (outside !== undefined) {
        return yield* new EatenAtOutsideDayError({ day, eatenAt: outside.eatenAt });
      }

      yield* entries.update(userId, moved, yield* DateTime.now);

      return moved;
    });

    return { log, update, remove, setMealTime };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
