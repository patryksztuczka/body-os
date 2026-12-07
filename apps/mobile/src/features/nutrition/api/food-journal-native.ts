import { Connectivity } from "@body-os/client-runtime/connectivity";
import { FoodJournalStorageError } from "@body-os/client-runtime/nutrition";
import { Effect, Layer, Queue, Stream } from "effect";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { NetworkState } from "expo-network";
import { openDatabaseAsync } from "expo-sqlite";

import { foodJournalStoreLayer } from "./food-journal-sqlite.ts";
import type { PhoneFoodJournal } from "./food-journal.atoms.ts";

const isOnline = (state: NetworkState) =>
  state.isConnected !== false && state.isInternetReachable !== false;

const NetworkConnectivityLayer = Layer.succeed(
  Connectivity,
  Connectivity.of({
    online: Stream.callback<boolean>((queue) =>
      Effect.gen(function* () {
        const subscription = addNetworkStateListener((state) => {
          Queue.offerUnsafe(queue, isOnline(state));
        });

        yield* Effect.addFinalizer(() => Effect.sync(() => subscription.remove()));

        const online = yield* Effect.tryPromise({
          try: () => getNetworkStateAsync(),
          catch: () => undefined,
        }).pipe(
          Effect.map(isOnline),
          Effect.orElseSucceed(() => true),
        );

        Queue.offerUnsafe(queue, online);
      }),
    ).pipe(Stream.changes),
  }),
);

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
