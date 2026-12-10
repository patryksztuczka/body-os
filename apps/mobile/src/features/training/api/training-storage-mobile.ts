import { Effect, Layer } from "effect";
import { openDatabaseAsync } from "expo-sqlite";

import { NetworkConnectivityLayer } from "../../../shared/network-connectivity.ts";
import { layerSqlite } from "./training-sqlite.ts";
import type { PhoneTrainingStorage } from "./training-storage.atoms.ts";
import { TrainingStorageError } from "./training-storage.errors.ts";

export const mobileTrainingStorage: PhoneTrainingStorage = (owner) =>
  Layer.mergeAll(
    layerSqlite(
      Effect.tryPromise({
        try: () => openDatabaseAsync(`training-${owner}.db`),
        catch: (cause) =>
          new TrainingStorageError({ operation: "open the training storage", cause }),
      }),
    ),
    NetworkConnectivityLayer,
  );
