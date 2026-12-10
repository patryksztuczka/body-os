import { FoodJournalStorageError } from "@body-os/client-runtime/nutrition";
import { Effect, Layer } from "effect";
import { openDatabaseAsync } from "expo-sqlite";

import { NetworkConnectivityLayer } from "../../../shared/network-connectivity.ts";
import { foodJournalStoreLayer } from "./food-journal-sqlite.ts";
import type { PhoneFoodJournal } from "./food-journal.atoms.ts";

export const nativeFoodJournal: PhoneFoodJournal = (owner) =>
  Layer.mergeAll(
    foodJournalStoreLayer(
      Effect.tryPromise({
        try: () => openDatabaseAsync(`food-journal-${owner}.db`),
        catch: (cause) =>
          new FoodJournalStorageError({ operation: "open the food journal", cause }),
      }),
    ),
    NetworkConnectivityLayer,
  );
