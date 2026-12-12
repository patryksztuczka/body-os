import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import type { Connectivity } from "@body-os/client-runtime/connectivity";
import { TrainingClient } from "@body-os/client-runtime/training";
import type {
  TrainingClientApi,
  TrainingClientError,
  TrainingProtocolError,
  TrainingUnavailableError,
} from "@body-os/client-runtime/training";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { Context, Effect, Layer, SubscriptionRef } from "effect";

import { answeredInTime, SessionUploadsLayer } from "./session-uploads.ts";
import { TrainingLocalStore } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";

type SavedCopy = "exercises" | "templates" | "plannedWorkouts";

export class SavedCopies extends Context.Service<
  SavedCopies,
  SubscriptionRef.SubscriptionRef<ReadonlySet<SavedCopy>>
>()("body-os/mobile/training/SavedCopies") {}

const SavedCopiesLayer = Layer.effect(
  SavedCopies,
  SubscriptionRef.make<ReadonlySet<SavedCopy>>(new Set()),
);

const StoredTrainingClientLayer = Layer.effect(
  TrainingClient,
  Effect.gen(function* () {
    const online = yield* TrainingClient;
    const store = yield* TrainingLocalStore;
    const savedCopies = yield* SavedCopies;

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

    const isShown = (copy: SavedCopy, shown: boolean) =>
      SubscriptionRef.update(savedCopies, (copies): ReadonlySet<SavedCopy> => {
        if (copies.has(copy) === shown) return copies;

        return shown
          ? new Set([...copies, copy])
          : new Set([...copies].filter((other) => other !== copy));
      });

    const orSavedCopy = <A>(
      copy: SavedCopy,
      live: Effect.Effect<ReadonlyArray<A>, TrainingClientError>,
      save: (fresh: ReadonlyArray<A>) => Effect.Effect<void, TrainingStorageError>,
      saved: Effect.Effect<ReadonlyArray<A>, TrainingStorageError>,
    ) => {
      const fromPhone = (failure: TrainingUnavailableError | TrainingProtocolError) =>
        saved.pipe(
          Effect.mapError(() => failure),
          Effect.filterOrFail(
            (found) => found.length > 0,
            () => failure,
          ),
          Effect.tap(() => isShown(copy, true)),
        );

      return answeredInTime(live).pipe(
        Effect.tap((fresh) => Effect.andThen(cached(save(fresh)), isShown(copy, false))),
        Effect.catchTags({
          TrainingUnavailableError: fromPhone,
          TrainingProtocolError: fromPhone,
        }),
      );
    };

    const wholeCatalog = orSavedCopy(
      "exercises",
      online.listExercises(),
      store.replaceExercises,
      store.listExercises,
    );

    const stored: TrainingClientApi = {
      ...online,
      listExercises: (filter) =>
        filter === undefined ? wholeCatalog : online.listExercises(filter),
      listTemplates: orSavedCopy(
        "templates",
        online.listTemplates,
        store.replaceTemplates,
        store.listTemplates,
      ),
      listPlannedWorkouts: (from, to) =>
        orSavedCopy(
          "plannedWorkouts",
          online.listPlannedWorkouts(from, to),
          (workouts) => store.replacePlannedWorkouts(from, to, workouts),
          store.listPlannedWorkouts(from, to),
        ),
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
      updateStrengthSession: (change) => Effect.tap(online.updateStrengthSession(change), markUsed),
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
    Layer.provideMerge(SavedCopiesLayer),
    Layer.provideMerge(phone),
    Layer.provideMerge(layer),
    Layer.catchTag("TrainingStorageError", () => layer),
  );
