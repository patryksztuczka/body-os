import {
  EatenAt,
  FoodEntry,
  FoodEntryChanges,
  FoodEntryId,
  movedTo,
  withChanges,
} from "@body-os/domain/nutrition/food-entry";
import { Meal } from "@body-os/domain/nutrition/meal";
import { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, DateTime, Order, Schema } from "effect";

export const JournalWrite = Schema.TaggedUnion({
  LogFood: { entries: Schema.NonEmptyArray(FoodEntry) },
  UpdateFoodEntry: { id: FoodEntryId, changes: FoodEntryChanges },
  DeleteFoodEntry: { id: FoodEntryId },
  SetMealTime: { day: Day, meal: Meal, eatenAt: EatenAt },
  CloseFoodDay: { day: Day, closedAt: Schema.DateTimeUtcFromString },
  ReopenFoodDay: { day: Day },
});

export type JournalWrite = typeof JournalWrite.Type;

export interface QueuedWrite {
  readonly seq: number;
  readonly write: JournalWrite;
}

export interface RejectedWrite extends QueuedWrite {
  readonly reason: string;
}

export interface Amendment {
  readonly replace: ReadonlyArray<QueuedWrite>;
  readonly remove: ReadonlyArray<number>;
  readonly append: ReadonlyArray<JournalWrite>;
}

export interface JournalDay {
  readonly entries: ReadonlyArray<FoodEntry>;
  readonly closedAt: DateTime.Utc | null;
}

const appended = (write: JournalWrite): Amendment => ({ replace: [], remove: [], append: [write] });

const movesMealOf = (queued: QueuedWrite, entry: FoodEntry) =>
  JournalWrite.guards.SetMealTime(queued.write) && queued.write.day === entry.day;

const updatesOf = (queued: ReadonlyArray<QueuedWrite>, id: FoodEntryId) =>
  queued.flatMap(({ seq, write }) =>
    JournalWrite.guards.UpdateFoodEntry(write) && write.id === id ? [seq] : [],
  );

type OpenLog = {
  readonly seq: number;
  readonly entries: Arr.NonEmptyReadonlyArray<FoodEntry>;
  readonly later: ReadonlyArray<QueuedWrite>;
};

const openLogOf = (
  pending: ReadonlyArray<QueuedWrite>,
  inFlight: number | undefined,
  id: FoodEntryId,
): OpenLog | undefined => {
  const open = pending.filter(({ seq }) => seq !== inFlight);

  for (const queued of open) {
    const { write } = queued;

    if (!JournalWrite.guards.LogFood(write)) continue;

    const entry = write.entries.find((logged) => logged.id === id);

    if (entry === undefined) continue;

    const later = open.filter(({ seq }) => seq > queued.seq);

    return later.some((after) => movesMealOf(after, entry))
      ? undefined
      : { seq: queued.seq, entries: write.entries, later };
  }

  return undefined;
};

export const amend = (
  pending: ReadonlyArray<QueuedWrite>,
  inFlight: number | undefined,
  write: JournalWrite,
): Amendment =>
  JournalWrite.match(write, {
    DeleteFoodEntry: ({ id }) => {
      const open = openLogOf(pending, inFlight, id);

      if (open === undefined) return appended(write);

      const kept = open.entries.filter((entry) => entry.id !== id);
      const updates = updatesOf(open.later, id);

      return Arr.isReadonlyArrayNonEmpty(kept)
        ? {
            replace: [{ seq: open.seq, write: JournalWrite.cases.LogFood.make({ entries: kept }) }],
            remove: updates,
            append: [],
          }
        : { replace: [], remove: [open.seq, ...updates], append: [] };
    },
    UpdateFoodEntry: ({ id, changes }) => {
      const open = openLogOf(pending, inFlight, id);

      if (open === undefined || open.later.length > 0) return appended(write);

      const entries = Arr.map(open.entries, (entry) =>
        entry.id === id ? withChanges(entry, changes) : entry,
      );

      return {
        replace: [{ seq: open.seq, write: JournalWrite.cases.LogFood.make({ entries }) }],
        remove: [],
        append: [],
      };
    },
    LogFood: appended,
    SetMealTime: appended,
    CloseFoodDay: appended,
    ReopenFoodDay: appended,
  });

const byEatenAt = Order.mapInput(DateTime.Order, (entry: FoodEntry) => entry.eatenAt);

export const mealEntriesOf = (
  entries: ReadonlyArray<FoodEntry>,
  day: Day,
  meal: Meal,
): ReadonlyArray<FoodEntry> =>
  Arr.sort(
    entries.filter((entry) => entry.day === day && entry.meal === meal),
    byEatenAt,
  );

const withMealMoved = (
  entries: ReadonlyArray<FoodEntry>,
  {
    day,
    meal,
    eatenAt,
  }: { readonly day: Day; readonly meal: Meal; readonly eatenAt: DateTime.Zoned },
): ReadonlyArray<FoodEntry> => {
  const mealEntries = mealEntriesOf(entries, day, meal);

  if (!Arr.isReadonlyArrayNonEmpty(mealEntries)) return entries;

  const moved = movedTo(mealEntries, eatenAt);

  return entries.map((entry) => moved.find(({ id }) => id === entry.id) ?? entry);
};

const applyWrite =
  (day: Day) =>
  (state: JournalDay, write: JournalWrite): JournalDay =>
    JournalWrite.match(write, {
      LogFood: ({ entries }) => ({
        ...state,
        entries: [
          ...state.entries,
          ...entries.filter((entry) => !state.entries.some(({ id }) => id === entry.id)),
        ],
      }),
      UpdateFoodEntry: ({ id, changes }) => ({
        ...state,
        entries: state.entries.map((entry) =>
          entry.id === id ? withChanges(entry, changes) : entry,
        ),
      }),
      DeleteFoodEntry: ({ id }) => ({
        ...state,
        entries: state.entries.filter((entry) => entry.id !== id),
      }),
      SetMealTime: (moved) => ({ ...state, entries: withMealMoved(state.entries, moved) }),
      CloseFoodDay: ({ day: closed, closedAt }) =>
        closed === day ? { ...state, closedAt } : state,
      ReopenFoodDay: ({ day: reopened }) =>
        reopened === day ? { ...state, closedAt: null } : state,
    });

export const applyWrites = (
  day: Day,
  saved: JournalDay,
  writes: ReadonlyArray<JournalWrite>,
): JournalDay => {
  const applied = writes.reduce(applyWrite(day), saved);

  return { ...applied, entries: applied.entries.filter((entry) => entry.day === day) };
};
