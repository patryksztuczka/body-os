import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import type { Connectivity } from "@body-os/client-runtime/connectivity";
import { TrainingClient } from "@body-os/client-runtime/training";
import type { TrainingClientApi } from "@body-os/client-runtime/training";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { Effect, Layer } from "effect";

import { answeredInTime, SessionUploadsLayer } from "./session-uploads.ts";
import { TrainingLocalStore } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";

const StoredTrainingClientLayer = Layer.effect(
  TrainingClient,
  Effect.gen(function* () {
    const online = yield* TrainingClient;
    const store = yield* TrainingLocalStore;

    const cached = (effect: Effect.Effect<void, TrainingStorageError>) =>
      Effect.catchTag(effect, "TrainingStorageError", ({ operation }) =>
        Effect.logWarning("training storage failed", { operation }),
      );

    const markUsed = ({ exercises, endedAt, startedAt, loggedAt }: StrengthSession) =>
      cached(
        store.markExercisesUsed(
          exercises.map(({ exerciseId }) => exerciseId),
          endedAt ?? startedAt ?? loggedAt,
        ),
      );

    const wholeCatalog = answeredInTime(online.listExercises()).pipe(
      Effect.tap((catalog) => cached(store.replaceExercises(catalog))),
      Effect.catchTag("TrainingUnavailableError", (unavailable) =>
        store.listExercises.pipe(
          Effect.mapError(() => unavailable),
          Effect.filterOrFail(
            (saved) => saved.length > 0,
            () => unavailable,
          ),
        ),
      ),
    );

    const stored: TrainingClientApi = {
      ...online,
      listExercises: (filter) =>
        filter === undefined ? wholeCatalog : online.listExercises(filter),
      createExercise: (exercise) =>
        Effect.tap(online.createExercise(exercise), (created) =>
          cached(store.saveExercises([created])),
        ),
      updateExerciseMapping: (change) =>
        Effect.tap(online.updateExerciseMapping(change), (mapped) =>
          cached(store.saveExercises([mapped])),
        ),
      setExerciseFavourite: (change) =>
        Effect.tap(online.setExerciseFavourite(change), ({ id, favourite }) =>
          cached(store.setExerciseFavouriteLocal(id, favourite)),
        ),
      logStrengthSession: (session) => Effect.tap(online.logStrengthSession(session), markUsed),
      confirmWorkoutDraft: (confirmation) =>
        Effect.tap(online.confirmWorkoutDraft(confirmation), ({ strengthSession }) =>
          markUsed(strengthSession),
        ),
    };

    return TrainingClient.of(stored);
  }),
);

export const layerWithTrainingStorage = (
  layer: ClientLayer,
  phone: Layer.Layer<TrainingLocalStore | Connectivity, TrainingStorageError>,
): ClientLayer =>
  SessionUploadsLayer.pipe(
    Layer.provideMerge(StoredTrainingClientLayer),
    Layer.provideMerge(phone),
    Layer.provideMerge(layer),
    Layer.catchTag("TrainingStorageError", () => layer),
  );
