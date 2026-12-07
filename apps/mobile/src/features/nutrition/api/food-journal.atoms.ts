import type { Connectivity } from "@body-os/client-runtime/connectivity";
import type { FoodJournalStorageError, FoodJournalStore } from "@body-os/client-runtime/nutrition";
import type { Layer } from "effect";
import { Atom } from "effect/reactivity";

export type PhoneFoodJournal = (
  owner: string,
) => Layer.Layer<FoodJournalStore | Connectivity, FoodJournalStorageError>;

export const phoneFoodJournal = Atom.make<PhoneFoodJournal | undefined>(undefined).pipe(
  Atom.keepAlive,
);
