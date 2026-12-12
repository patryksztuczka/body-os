import { dayOfDrunkAt, Drink, DrinkDay, DrinkId } from "@body-os/domain/context/drink";
import type { NewDrink } from "@body-os/domain/context/drink";
import type { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Deferred, Duration, Effect, Exit, Option } from "effect";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";

import { clientRuntime, randomUuid } from "../atom-runtime/index.ts";
import { Drinks } from "./drinks.ts";
import type { WaterGoalChange } from "./drinks.ts";

export const drinkReactivity = ["drinks"] as const;

export const DRINK_NOTICE_SECONDS = 5;

export type DrinkToLog = Omit<NewDrink, "id">;

type PendingDrinkChanges = {
  readonly added: ReadonlyArray<Drink>;
  readonly deleted: ReadonlySet<DrinkId>;
};

const emptyPending: PendingDrinkChanges = {
  added: [],
  deleted: new Set(),
};

const pendingDrinkChanges = Atom.make<PendingDrinkChanges>(emptyPending).pipe(Atom.keepAlive);

const inFlightLogs = Atom.make<ReadonlyMap<DrinkId, Deferred.Deferred<boolean>>>(
  new Map<DrinkId, Deferred.Deferred<boolean>>(),
).pipe(Atom.keepAlive);

const inFlightDeletes = Atom.make<ReadonlySet<DrinkId>>(new Set<DrinkId>()).pipe(Atom.keepAlive);

const sortDrinks = (drinks: ReadonlyArray<Drink>): ReadonlyArray<Drink> =>
  [...drinks].sort(
    (left, right) => DateTime.toEpochMillis(left.drunkAt) - DateTime.toEpochMillis(right.drunkAt),
  );

const applyPending = (day: DrinkDay, pending: PendingDrinkChanges): DrinkDay => {
  if (pending.added.length === 0 && pending.deleted.size === 0) return day;

  const kept = day.drinks.filter((drink) => !pending.deleted.has(drink.id));
  const keptIds = new Set(kept.map((drink) => drink.id));

  const extra = pending.added.filter(
    (drink) => drink.day === day.day && !pending.deleted.has(drink.id) && !keptIds.has(drink.id),
  );

  if (kept.length === day.drinks.length && extra.length === 0) return day;

  return new DrinkDay({
    day: day.day,
    drinks: sortDrinks([...kept, ...extra]),
    waterGoal: day.waterGoal,
  });
};

const prunePending = (
  pending: PendingDrinkChanges,
  fetched: DrinkDay,
  logging: ReadonlyMap<DrinkId, Deferred.Deferred<boolean>>,
  deleting: ReadonlySet<DrinkId>,
): PendingDrinkChanges => {
  if (pending.added.length === 0 && pending.deleted.size === 0) return pending;

  const fetchedIds = new Set(fetched.drinks.map((drink) => drink.id));

  const added = pending.added.filter(
    (drink) => drink.day !== fetched.day || logging.has(drink.id) || !fetchedIds.has(drink.id),
  );

  const deleted = new Set(
    [...pending.deleted].filter((id) => deleting.has(id) || fetchedIds.has(id)),
  );

  if (added.length === pending.added.length && deleted.size === pending.deleted.size) {
    return pending;
  }

  return { added, deleted };
};

const remoteDrinkDay = Atom.family((day: Day) =>
  clientRuntime
    .atom(
      Effect.gen(function* () {
        const registry = yield* AtomRegistry.AtomRegistry;
        const fetched = yield* Drinks.use((client) => client.getDay(day));

        registry.update(pendingDrinkChanges, (current) =>
          prunePending(current, fetched, registry.get(inFlightLogs), registry.get(inFlightDeletes)),
        );

        return fetched;
      }),
    )
    .pipe(Atom.withReactivity(drinkReactivity)),
);

export const drinkDay = Atom.family((day: Day) =>
  Atom.readable(
    (get) => {
      const remote = get(remoteDrinkDay(day));
      const pending = get(pendingDrinkChanges);

      return AsyncResult.map(remote, (value) => applyPending(value, pending));
    },
    (refresh) => refresh(remoteDrinkDay(day)),
  ),
);

const newDrinkId = Effect.map(randomUuid, (uuid) => DrinkId.make(uuid));

export const loggedDrinkNotice = Atom.make<Option.Option<Drink>>(Option.none()).pipe(
  Atom.keepAlive,
);

export const showLoggedDrink = clientRuntime
  .fn(
    Effect.fnUntraced(function* (drink: Drink) {
      const registry = yield* AtomRegistry.AtomRegistry;

      registry.set(loggedDrinkNotice, Option.some(drink));

      yield* Effect.sleep(Duration.seconds(DRINK_NOTICE_SECONDS));

      registry.update(loggedDrinkNotice, (shown) =>
        Option.exists(shown, (current) => current.id === drink.id) ? Option.none() : shown,
      );
    }),
  )
  .pipe(Atom.keepAlive);

const clearNoticeOf = (registry: AtomRegistry.AtomRegistry, id: DrinkId) =>
  registry.update(loggedDrinkNotice, (shown) =>
    Option.exists(shown, (current) => current.id === id) ? Option.none() : shown,
  );

const dropPendingAdded = (current: PendingDrinkChanges, id: DrinkId): PendingDrinkChanges => ({
  ...current,
  added: current.added.filter((entry) => entry.id !== id),
});

const dropPendingDeleted = (current: PendingDrinkChanges, id: DrinkId): PendingDrinkChanges => {
  if (!current.deleted.has(id)) return current;

  const deleted = new Set(current.deleted);

  deleted.delete(id);

  return { ...current, deleted };
};

export const logDrink = clientRuntime.fn(
  Effect.fnUntraced(function* (drink: DrinkToLog) {
    const id = yield* newDrinkId;
    const registry = yield* AtomRegistry.AtomRegistry;
    const now = yield* DateTime.now;
    const drunkAt = drink.drunkAt ?? DateTime.setZoneOffset(now, 0);

    const optimistic = new Drink({
      id,
      kind: drink.kind,
      day: dayOfDrunkAt(drunkAt),
      drunkAt,
    });

    const settled = yield* Deferred.make<boolean>();

    Atom.batch(() => {
      registry.update(inFlightLogs, (current) => {
        const next = new Map(current);

        next.set(id, settled);

        return next;
      });
      registry.update(pendingDrinkChanges, (current) =>
        current.deleted.has(id) ? current : { ...current, added: [...current.added, optimistic] },
      );
      registry.set(showLoggedDrink, optimistic);
    });

    return yield* Drinks.use((client) => client.log({ ...drink, id })).pipe(
      Effect.tap((saved) =>
        Effect.sync(() =>
          Atom.batch(() => {
            registry.update(pendingDrinkChanges, (current) =>
              current.deleted.has(id)
                ? current
                : {
                    ...current,
                    added: current.added.map((entry) => (entry.id === id ? saved : entry)),
                  },
            );
            registry.update(loggedDrinkNotice, (shown) =>
              Option.exists(shown, (current) => current.id === id) ? Option.some(saved) : shown,
            );
          }),
        ),
      ),
      Effect.tapError(() =>
        Effect.sync(() =>
          Atom.batch(() => {
            registry.update(pendingDrinkChanges, (current) => dropPendingAdded(current, id));
            clearNoticeOf(registry, id);
          }),
        ),
      ),
      Effect.onExit((exit) =>
        Deferred.succeed(settled, Exit.isSuccess(exit)).pipe(
          Effect.andThen(
            Effect.sync(() =>
              registry.update(inFlightLogs, (current) => {
                const next = new Map(current);

                next.delete(id);

                return next;
              }),
            ),
          ),
        ),
      ),
    );
  }),
  { concurrent: true, reactivityKeys: drinkReactivity },
);

export const deleteDrink = clientRuntime.fn(
  Effect.fnUntraced(function* (id: DrinkId) {
    const registry = yield* AtomRegistry.AtomRegistry;
    const pendingLog = registry.get(inFlightLogs).get(id);

    Atom.batch(() => {
      registry.update(inFlightDeletes, (current) => {
        const next = new Set(current);

        next.add(id);

        return next;
      });
      registry.update(pendingDrinkChanges, (current) => {
        const deleted = new Set(current.deleted);

        deleted.add(id);

        return { ...current, deleted };
      });
      clearNoticeOf(registry, id);
    });

    const releaseInFlight = Effect.sync(() =>
      registry.update(inFlightDeletes, (current) => {
        const next = new Set(current);

        next.delete(id);

        return next;
      }),
    );

    const shouldDelete = pendingLog === undefined ? true : yield* Deferred.await(pendingLog);

    if (!shouldDelete) {
      Atom.batch(() => {
        registry.update(pendingDrinkChanges, (current) =>
          dropPendingDeleted(dropPendingAdded(current, id), id),
        );
      });
      yield* releaseInFlight;

      return;
    }

    return yield* Drinks.use((client) => client.delete(id)).pipe(
      Effect.tap(() =>
        Effect.sync(() =>
          registry.update(pendingDrinkChanges, (current) => dropPendingAdded(current, id)),
        ),
      ),
      Effect.tapError(() =>
        Effect.sync(() =>
          registry.update(pendingDrinkChanges, (current) => dropPendingDeleted(current, id)),
        ),
      ),
      Effect.ensuring(releaseInFlight),
    );
  }),
  { concurrent: true, reactivityKeys: drinkReactivity },
);

export const setWaterGoal = clientRuntime.fn(
  (goal: WaterGoalChange) => Drinks.use((client) => client.setWaterGoal(goal)),
  { reactivityKeys: drinkReactivity },
);
