import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { Food, foodReferenceOf, isFoodOf, loggedEntryOf } from "@body-os/domain/nutrition/food";
import { DayClosure, entriesOf, foodDayOf } from "@body-os/domain/nutrition/food-day";
import type { FoodDay } from "@body-os/domain/nutrition/food-day";
import { dayOfEatenAt, movedTo, withChanges } from "@body-os/domain/nutrition/food-entry";
import type { FoodEntry, FoodEntryId, NewFoodEntry } from "@body-os/domain/nutrition/food-entry";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import {
  EatenBeforeSection,
  FoodSearch,
  FoodSearchSection,
  PersonalProductsSection,
  RecipesSection,
} from "@body-os/domain/nutrition/food-search";
import type { SearchQuery } from "@body-os/domain/nutrition/food-search";
import { goalInForce } from "@body-os/domain/nutrition/nutrition-goal";
import {
  EatenAtOutsideDayError,
  FoodDayClosedError,
  FoodDayEmptyError,
  FoodEntryNotFoundError,
  MealNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type {
  PersonalProductNotFoundError,
  ProductNotFoundError,
  RecipeNotFoundError,
} from "@body-os/domain/nutrition/nutrition.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import {
  Array as Arr,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Queue,
  Ref,
  Result,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";

import type { ClientLayer } from "../atom-runtime/index.ts";
import { Connectivity } from "../connectivity/index.ts";
import { amend, applyWrites, JournalWrite, mealEntriesOf } from "./food-journal-write.ts";
import type { RejectedWrite } from "./food-journal-write.ts";
import type { FoodJournalStorageError } from "./food-journal.errors.ts";
import { FoodJournalStore } from "./food-journal.store.ts";
import type { CachePatch, SavedList } from "./food-journal.store.ts";
import { NutritionUnavailableError } from "./nutrition-client.errors.ts";
import { NutritionClient } from "./nutrition-client.ts";
import type { MealTime, NutritionClientApi, NutritionClientError } from "./nutrition-client.ts";
import { searchWords } from "./search-words.ts";

export interface FoodJournalStatus {
  readonly reachable: boolean;
  readonly pending: number;
  readonly rejected: ReadonlyArray<RejectedWrite>;
}

export interface FoodJournalApi {
  readonly status: Stream.Stream<FoodJournalStatus>;
  readonly savedAt: (day: Day) => Effect.Effect<DateTime.Utc | null, NutritionUnavailableError>;
  readonly searchOwnFoods: (
    query: SearchQuery,
  ) => Effect.Effect<FoodSearch, NutritionUnavailableError>;
  readonly dismissRejected: Effect.Effect<void, NutritionUnavailableError>;
  readonly sync: <R>(onSettled: Effect.Effect<void, never, R>) => Effect.Effect<never, never, R>;
}

export const REACHABLE: FoodJournalStatus = { reachable: true, pending: 0, rejected: [] };

export class FoodJournal extends Context.Service<FoodJournal, FoodJournalApi>()(
  "body-os/client-runtime/nutrition/FoodJournal",
) {}

type Tagged = { readonly _tag: string };

type WriteError =
  | FoodDayClosedError
  | FoodDayEmptyError
  | FoodEntryNotFoundError
  | MealNotFoundError
  | EatenAtOutsideDayError
  | ProductNotFoundError
  | PersonalProductNotFoundError
  | RecipeNotFoundError
  | NutritionClientError;

type Queued<A> = { readonly write: JournalWrite; readonly result: A };

const SEND_TIMEOUT = Duration.seconds(10);

const RETRY_FIRST = Duration.seconds(2);

const RETRY_MAX = Duration.minutes(1);

const RETRY_DOUBLINGS_MAX = 10;

const retryDelay = (failures: number) =>
  Duration.min(
    Duration.times(RETRY_FIRST, 2 ** Math.min(failures - 1, RETRY_DOUBLINGS_MAX)),
    RETRY_MAX,
  );

const NO_CHANGE: CachePatch = { upsert: [], remove: [], closures: [] };

const unavailable = (reason: string) => new NutritionUnavailableError({ reason });

const fromStorage = (error: FoodJournalStorageError) =>
  unavailable(`The phone could not ${error.operation}.`);

const isTransient = (error: Tagged) =>
  Predicate.isTagged(error, "NutritionUnavailableError") ||
  Predicate.isTagged(error, "UnauthorizedError");

const newEntryOf = (entry: FoodEntry): NewFoodEntry => ({
  id: entry.id,
  food: entry.food,
  amount: entry.amount,
  serving: entry.serving,
  meal: entry.meal,
  eatenAt: entry.eatenAt,
});

const foodsOfSearch = (search: FoodSearch): ReadonlyArray<Food> =>
  search.sections.flatMap((section): ReadonlyArray<Food> =>
    FoodSearchSection.match(section, {
      RecipesSection: ({ recipes }) => recipes,
      PersonalProductsSection: ({ products }) => products,
      EatenBeforeSection: ({ foods }) => foods.map(({ food }) => food),
      CatalogSection: ({ products }) => products,
    }),
  );

export const FoodJournalLayer = Layer.effectContext(
  Effect.gen(function* () {
    const online = yield* NutritionClient;
    const store = yield* FoodJournalStore;
    const connectivity = yield* Connectivity;

    const status = yield* SubscriptionRef.make(REACHABLE);
    const connected = yield* Ref.make(true);
    const inFlight = yield* Ref.make<number | undefined>(undefined);
    const sending = yield* Semaphore.make(1);
    const queueing = yield* Semaphore.make(1);
    const wakeups = yield* Queue.sliding<void>(1);
    const recovered = yield* Ref.make(false);
    const probing = yield* Ref.make(false);
    const scope = yield* Effect.scope;

    const wake = Effect.asVoid(Queue.offer(wakeups, undefined));

    const stored = <A>(effect: Effect.Effect<A, FoodJournalStorageError>) =>
      Effect.mapError(effect, fromStorage);

    const cached = (effect: Effect.Effect<void, FoodJournalStorageError>) =>
      Effect.catchTag(effect, "FoodJournalStorageError", (error) =>
        Effect.logWarning("food journal storage failed", { operation: error.operation }),
      );

    const refreshStatus = cached(
      Effect.gen(function* () {
        const pending = yield* store.pending;
        const rejected = yield* store.rejected;

        yield* SubscriptionRef.update(status, (current) => ({
          ...current,
          pending: pending.length,
          rejected,
        }));
      }),
    );

    const markReachable = (reachable: boolean) =>
      Effect.gen(function* () {
        const before = yield* SubscriptionRef.getAndUpdate(status, (current) => ({
          ...current,
          reachable,
        }));

        if (reachable && !before.reachable) {
          yield* Ref.set(recovered, true);
          yield* wake;
        }
      });

    yield* connectivity.online.pipe(
      Stream.runForEach((isOnline) =>
        Effect.gen(function* () {
          yield* Ref.set(connected, isOnline);

          if (isOnline) yield* wake;
          else yield* markReachable(false);
        }),
      ),
      Effect.forkScoped,
    );

    yield* refreshStatus;

    const remote = <A, E extends Tagged>(effect: Effect.Effect<A, E>) =>
      effect.pipe(
        Effect.timeoutOrElse({
          duration: SEND_TIMEOUT,
          orElse: () => Effect.fail(unavailable("The api did not answer in time.")),
        }),
        Effect.tap(() => markReachable(true)),
        Effect.tapError((error) =>
          markReachable(!Predicate.isTagged(error, "NutritionUnavailableError")),
        ),
      );

    const localDay = (day: Day) =>
      stored(
        Effect.gen(function* () {
          const saved = yield* store.foodDay(day);
          const goal = saved.savedAt === null ? goalInForce(yield* store.goals, day) : saved.goal;
          const pending = yield* store.pending;

          const applied = applyWrites(
            day,
            saved,
            pending.map(({ write }) => write),
          );

          return foodDayOf({ day, entries: applied.entries, goal, closedAt: applied.closedAt });
        }),
      );

    const localEntry = Effect.fnUntraced(function* (id: FoodEntryId) {
      const pending = yield* stored(store.pending);
      const saved = Option.getOrUndefined(yield* stored(store.entry(id)));

      const logged = pending
        .flatMap(({ write }) => (JournalWrite.guards.LogFood(write) ? write.entries : []))
        .find((entry) => entry.id === id);

      const day = (saved ?? logged)?.day;

      if (day === undefined) return undefined;

      const foodDay = yield* localDay(day);

      return entriesOf(foodDay).find((entry) => entry.id === id);
    });

    const requireOpen = Effect.fnUntraced(function* (days: ReadonlyArray<Day>) {
      for (const day of Arr.dedupe(days)) {
        const foodDay = yield* localDay(day);

        if (foodDay.closedAt !== null) return yield* new FoodDayClosedError({ day });
      }
    });

    const enqueue = (write: JournalWrite) =>
      Effect.gen(function* () {
        yield* Semaphore.withPermits(
          queueing,
          1,
        )(
          Effect.gen(function* () {
            const pending = yield* store.pending;

            yield* store.amend(amend(pending, yield* Ref.get(inFlight), write));
          }),
        ).pipe(stored);
        yield* refreshStatus;
        yield* wake;
      });

    const submit = <A, E extends Tagged>(options: {
      readonly send: Effect.Effect<A, E | NutritionClientError>;
      readonly queue: Effect.Effect<Queued<A>, E | NutritionClientError>;
      readonly patch: (result: A) => CachePatch;
    }): Effect.Effect<A, E | NutritionClientError> => {
      const queued = Effect.gen(function* () {
        const { write, result } = yield* options.queue;

        yield* enqueue(write);

        return result;
      });

      return Effect.gen(function* () {
        const { reachable } = yield* SubscriptionRef.get(status);
        const pending = yield* stored(store.pending);

        if (!(yield* Ref.get(connected)) || !reachable || pending.length > 0) return yield* queued;

        return yield* Semaphore.withPermits(
          sending,
          1,
        )(
          Effect.gen(function* () {
            if ((yield* stored(store.pending)).length > 0) return yield* queued;

            return yield* remote(options.send).pipe(
              Effect.tap((result) => cached(store.patch(options.patch(result)))),
              Effect.catchTag("NutritionUnavailableError", () => queued),
            );
          }),
        );
      });
    };

    const patched = (effect: Effect.Effect<CachePatch, WriteError>) => effect;

    const sendWrite = (write: JournalWrite) =>
      JournalWrite.match(write, {
        LogFood: ({ entries }) =>
          patched(
            Effect.map(online.logFood(Arr.map(entries, newEntryOf)), (logged) => ({
              ...NO_CHANGE,
              upsert: logged,
            })),
          ),
        UpdateFoodEntry: ({ id, changes }) =>
          patched(
            Effect.map(online.updateFoodEntry({ id, ...changes }), (entry) => ({
              ...NO_CHANGE,
              upsert: [entry],
            })),
          ),
        DeleteFoodEntry: ({ id }) =>
          patched(Effect.as(online.deleteFoodEntry(id), { ...NO_CHANGE, remove: [id] })),
        SetMealTime: (time) =>
          patched(
            Effect.map(online.setMealTime(time), (moved) => ({ ...NO_CHANGE, upsert: moved })),
          ),
        CloseFoodDay: ({ day }) =>
          patched(
            Effect.map(online.closeFoodDay(day), ({ closedAt }) => ({
              ...NO_CHANGE,
              closures: [{ day, closedAt }],
            })),
          ),
        ReopenFoodDay: ({ day }) =>
          patched(
            Effect.as(online.reopenFoodDay(day), {
              ...NO_CHANGE,
              closures: [{ day, closedAt: null }],
            }),
          ),
      });

    const takeNext = Semaphore.withPermits(
      queueing,
      1,
    )(
      Effect.gen(function* () {
        const [next] = yield* store.pending;

        yield* Ref.set(inFlight, next?.seq);

        return next;
      }),
    );

    const settleOne = Effect.fnUntraced(function* () {
      const next = yield* takeNext;

      if (next === undefined) return "empty" as const;

      const sent = yield* Effect.result(remote(sendWrite(next.write)));

      if (Result.isFailure(sent) && isTransient(sent.failure)) {
        yield* Ref.set(inFlight, undefined);

        return "stalled" as const;
      }

      yield* Semaphore.withPermits(
        queueing,
        1,
      )(
        Effect.andThen(
          Result.match(sent, {
            onSuccess: (patch) => store.settle(next.seq, patch),
            onFailure: (error) => store.reject(next.seq, error._tag),
          }),
          Ref.set(inFlight, undefined),
        ),
      );

      return "settled" as const;
    });

    const flush = Semaphore.withPermits(
      sending,
      1,
    )(
      Effect.gen(function* () {
        let settled = false;

        while (yield* Ref.get(connected)) {
          const outcome = yield* settleOne();

          if (outcome !== "settled") return { stalled: outcome === "stalled", settled };

          settled = true;
        }

        return { stalled: true, settled };
      }),
    ).pipe(
      Effect.ensuring(Ref.set(inFlight, undefined)),
      Effect.catchTag("FoodJournalStorageError", (error) =>
        Effect.as(Effect.logWarning("food journal sync failed", { operation: error.operation }), {
          stalled: true,
          settled: false,
        }),
      ),
    );

    const sync = <R>(onSettled: Effect.Effect<void, never, R>): Effect.Effect<never, never, R> =>
      Effect.gen(function* () {
        let failures = 0;

        while (true) {
          const { stalled, settled } = yield* flush;

          yield* refreshStatus;

          if (settled || (yield* Ref.getAndSet(recovered, false))) yield* onSettled;

          if (stalled) {
            failures += 1;
            yield* Effect.raceFirst(Queue.take(wakeups), Effect.sleep(retryDelay(failures)));
          } else {
            failures = 0;
            yield* Queue.take(wakeups);
          }
        }
      });

    const probe = <E extends Tagged>(effect: Effect.Effect<void, E>) =>
      Effect.gen(function* () {
        if (yield* Ref.getAndSet(probing, true)) return;

        yield* remote(effect).pipe(
          Effect.ignore,
          Effect.ensuring(Ref.set(probing, false)),
          Effect.forkIn(scope),
        );
      });

    const readThrough = <A, E extends Tagged>(
      fetch: Effect.Effect<A, E>,
      save: (value: A) => Effect.Effect<void, FoodJournalStorageError>,
      fallback: Effect.Effect<A, E | NutritionUnavailableError>,
    ): Effect.Effect<A, E | NutritionUnavailableError> =>
      Effect.gen(function* () {
        if (!(yield* Ref.get(connected))) {
          return yield* fallback;
        }

        if (!(yield* SubscriptionRef.get(status)).reachable) {
          yield* probe(Effect.flatMap(fetch, (value) => cached(save(value))));

          return yield* fallback;
        }

        return yield* remote(fetch).pipe(
          Effect.tap((value) => cached(save(value))),
          Effect.catchTag("NutritionUnavailableError", () => fallback),
        );
      });

    const notOnPhone = unavailable("The phone has no saved copy of this.");

    const catalogUnreachable = unavailable("The catalog cannot be reached from the phone.");

    const savedList = <A>(
      load: Effect.Effect<Option.Option<SavedList<A>>, FoodJournalStorageError>,
    ) =>
      Effect.flatMap(
        stored(load),
        Option.match({
          onNone: () => Effect.fail(notOnPhone),
          onSome: ({ items }) => Effect.succeed(items),
        }),
      );

    const now = DateTime.now;

    const getFoodDay = (day: Day) =>
      readThrough(
        online.getFoodDay(day),
        (foodDay: FoodDay) => Effect.flatMap(now, (savedAt) => store.saveFoodDay(foodDay, savedAt)),
        localDay(day),
      ).pipe(Effect.flatMap(() => localDay(day)));

    const logFood: NutritionClientApi["logFood"] = (entries) =>
      submit({
        send: online.logFood(entries),
        queue: Effect.gen(function* () {
          const loggedAt = DateTime.setZoneOffset(yield* now, 0);

          const logged = yield* Effect.forEach(entries, (input) =>
            Effect.flatMap(
              stored(store.food(input.food)),
              Option.match({
                onNone: () => Effect.fail(unavailable("This Food is not saved on the phone.")),
                onSome: (food) =>
                  Effect.succeed(loggedEntryOf(input, food, input.eatenAt ?? loggedAt)),
              }),
            ),
          );

          yield* requireOpen(logged.map(({ day }) => day));

          return {
            write: JournalWrite.cases.LogFood.make({ entries: logged }),
            result: logged,
          };
        }),
        patch: (logged) => ({ ...NO_CHANGE, upsert: logged }),
      });

    const updateFoodEntry: NutritionClientApi["updateFoodEntry"] = ({ id, ...changes }) =>
      submit({
        send: online.updateFoodEntry({ id, ...changes }),
        queue: Effect.gen(function* () {
          const entry = yield* localEntry(id);

          if (entry === undefined) return yield* new FoodEntryNotFoundError({ id });

          const changed = withChanges(entry, changes);

          yield* requireOpen([entry.day, changed.day]);

          return {
            write: JournalWrite.cases.UpdateFoodEntry.make({ id, changes }),
            result: changed,
          };
        }),
        patch: (entry) => ({ ...NO_CHANGE, upsert: [entry] }),
      });

    const deleteFoodEntry: NutritionClientApi["deleteFoodEntry"] = (id) =>
      submit({
        send: online.deleteFoodEntry(id),
        queue: Effect.gen(function* () {
          const entry = yield* localEntry(id);

          if (entry !== undefined) yield* requireOpen([entry.day]);

          return { write: JournalWrite.cases.DeleteFoodEntry.make({ id }), result: undefined };
        }),
        patch: () => ({ ...NO_CHANGE, remove: [id] }),
      });

    const setMealTime: NutritionClientApi["setMealTime"] = (time: MealTime) =>
      submit({
        send: online.setMealTime(time),
        queue: Effect.gen(function* () {
          const { day, meal, eatenAt } = time;

          if (dayOfEatenAt(eatenAt) !== day) {
            return yield* new EatenAtOutsideDayError({ day, eatenAt });
          }

          const foodDay = yield* localDay(day);
          const mealEntries = mealEntriesOf(entriesOf(foodDay), day, meal);

          if (!Arr.isReadonlyArrayNonEmpty(mealEntries)) {
            return yield* new MealNotFoundError({ day, meal });
          }

          if (foodDay.closedAt !== null) return yield* new FoodDayClosedError({ day });

          const moved = movedTo(mealEntries, eatenAt);
          const outside = moved.find((entry) => dayOfEatenAt(entry.eatenAt) !== day);

          if (outside !== undefined) {
            return yield* new EatenAtOutsideDayError({ day, eatenAt: outside.eatenAt });
          }

          return { write: JournalWrite.cases.SetMealTime.make(time), result: moved };
        }),
        patch: (moved) => ({ ...NO_CHANGE, upsert: moved }),
      });

    const closeFoodDay: NutritionClientApi["closeFoodDay"] = (day) =>
      submit({
        send: online.closeFoodDay(day),
        queue: Effect.gen(function* () {
          const foodDay = yield* localDay(day);

          if (foodDay.meals.length === 0) return yield* new FoodDayEmptyError({ day });

          const closedAt = yield* now;

          return {
            write: JournalWrite.cases.CloseFoodDay.make({ day, closedAt }),
            result: new DayClosure({ day, closedAt }),
          };
        }),
        patch: ({ closedAt }) => ({ ...NO_CHANGE, closures: [{ day, closedAt }] }),
      });

    const reopenFoodDay: NutritionClientApi["reopenFoodDay"] = (day) =>
      submit({
        send: online.reopenFoodDay(day),
        queue: Effect.succeed({
          write: JournalWrite.cases.ReopenFoodDay.make({ day }),
          result: undefined,
        }),
        patch: () => ({ ...NO_CHANGE, closures: [{ day, closedAt: null }] }),
      });

    const savingFood = <A extends Food, E>(effect: Effect.Effect<A, E>) =>
      Effect.tap(effect, (food) => cached(store.saveFoods([food])));

    const forgetting =
      (reference: FoodReference) =>
      <A, E>(effect: Effect.Effect<A, E>) =>
        Effect.tap(effect, () => cached(store.removeFood(reference)));

    const decorated: NutritionClientApi = {
      ...online,
      getFoodDay,
      logFood,
      updateFoodEntry,
      deleteFoodEntry,
      setMealTime,
      closeFoodDay,
      reopenFoodDay,
      listRecentFoods: readThrough(
        online.listRecentFoods,
        (foods) => Effect.flatMap(now, (savedAt) => store.saveRecentFoods(foods, savedAt)),
        savedList(store.recentFoods),
      ),
      listFavourites: readThrough(
        online.listFavourites,
        (foods) => Effect.flatMap(now, (savedAt) => store.saveFavourites(foods, savedAt)),
        savedList(store.favourites),
      ),
      listRecipes: readThrough(
        online.listRecipes,
        (recipes) => Effect.flatMap(now, (savedAt) => store.saveRecipes(recipes, savedAt)),
        savedList(store.recipes),
      ),
      searchProducts: (query) =>
        readThrough(
          online.searchProducts(query),
          (search) => store.saveFoods(foodsOfSearch(search)),
          Effect.fail(catalogUnreachable),
        ),
      findProductByBarcode: (barcode: CatalogCode) =>
        readThrough(
          online.findProductByBarcode(barcode),
          (product) => store.saveFoods([product]),
          Effect.flatMap(
            stored(store.ownProduct(barcode)),
            Option.match({ onNone: () => Effect.fail(catalogUnreachable), onSome: Effect.succeed }),
          ),
        ),
      setNutritionGoal: (change) =>
        Effect.tap(online.setNutritionGoal(change), (goal) => cached(store.saveGoal(goal))),
      addServing: (serving) => savingFood(online.addServing(serving)),
      createPersonalProduct: (product) => savingFood(online.createPersonalProduct(product)),
      updatePersonalProduct: (update) => savingFood(online.updatePersonalProduct(update)),
      deletePersonalProduct: (id) =>
        forgetting(FoodReference.cases.PersonalProduct.make({ id }))(
          online.deletePersonalProduct(id),
        ),
      createRecipe: (details) => savingFood(online.createRecipe(details)),
      createRecipeFromMeal: (meal) => savingFood(online.createRecipeFromMeal(meal)),
      updateRecipe: (update) => savingFood(online.updateRecipe(update)),
      deleteRecipe: (id) =>
        forgetting(FoodReference.cases.Recipe.make({ id }))(online.deleteRecipe(id)),
    };

    const searchOwnFoods = (query: SearchQuery) =>
      stored(
        Effect.gen(function* () {
          const found = yield* store.searchOwnFoods(searchWords(query));

          const recents = Option.match(yield* store.recentFoods, {
            onNone: () => [],
            onSome: ({ items }) => items,
          });

          const eaten = recents.filter((recent) =>
            found.some((food) => isFoodOf(food, foodReferenceOf(recent.food))),
          );

          const fresh = found.filter(
            (food) => !eaten.some((recent) => isFoodOf(recent.food, foodReferenceOf(food))),
          );

          const recipes = fresh.filter(Food.guards.Recipe);
          const products = fresh.filter(Food.guards.PersonalProduct);

          return new FoodSearch({
            query,
            sections: [
              new RecipesSection({ count: recipes.length, recipes }),
              new PersonalProductsSection({ count: products.length, products }),
              new EatenBeforeSection({ count: eaten.length, foods: eaten }),
            ],
          });
        }),
      );

    const journal = FoodJournal.of({
      status: SubscriptionRef.changes(status),
      savedAt: (day) => stored(Effect.map(store.foodDay(day), ({ savedAt }) => savedAt)),
      searchOwnFoods,
      dismissRejected: Effect.andThen(stored(store.dismissRejected), refreshStatus),
      sync,
    });

    return Context.make(NutritionClient, NutritionClient.of(decorated)).pipe(
      Context.add(FoodJournal, journal),
    );
  }),
);

export const layerWithFoodJournal = (
  layer: ClientLayer,
  phone: Layer.Layer<FoodJournalStore | Connectivity, FoodJournalStorageError>,
): ClientLayer =>
  FoodJournalLayer.pipe(
    Layer.provide(phone),
    Layer.provideMerge(layer),
    Layer.catchTag("FoodJournalStorageError", () => layer),
  );
