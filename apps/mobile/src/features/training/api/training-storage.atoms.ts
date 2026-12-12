import { clientRuntime } from "@body-os/client-runtime/atom-runtime";
import type { Connectivity } from "@body-os/client-runtime/connectivity";
import {
  exercises,
  savedPlanReactivity,
  strengthSessionReactivity,
  TrainingClient,
  trainingReactivity,
} from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { Array as Arr, DateTime, Effect, Option, Order, Stream, SubscriptionRef } from "effect";
import type { Layer } from "effect";
import { Atom, Reactivity } from "effect/reactivity";

import { fromStorage, SessionUpload, SessionUploads } from "./session-uploads.ts";
import { TrainingLocalStore } from "./training-sqlite.ts";
import type { ExerciseSearch, ExerciseTab, PendingSessionWrite } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";
import { SavedCopies } from "./training-storage.ts";

export type PhoneTrainingStorage = (
  owner: string,
) => Layer.Layer<TrainingLocalStore | Connectivity, TrainingStorageError>;

export const phoneTrainingStorage = Atom.make<PhoneTrainingStorage | undefined>(undefined).pipe(
  Atom.keepAlive,
);

const pendingSessionKeys = ["training-pending-sessions"] as const;

const uploadedSessionKeys = [...strengthSessionReactivity, ...pendingSessionKeys];

const savedPlanShown = Effect.flatMap(
  Effect.serviceOption(SavedCopies),
  Option.match({
    onNone: () => Effect.succeed(false),
    onSome: (copies) => Effect.map(SubscriptionRef.get(copies), ({ size }) => size > 0),
  }),
);

export const showsSavedPlan = clientRuntime.atom(
  Stream.unwrap(
    Effect.map(
      Effect.serviceOption(SavedCopies),
      Option.match({
        onNone: () => Stream.succeed(false),
        onSome: (copies) => Stream.map(SubscriptionRef.changes(copies), ({ size }) => size > 0),
      }),
    ),
  ),
);

export const refreshSavedPlan = clientRuntime.fn(() => Reactivity.invalidate(savedPlanReactivity));

export const sessionUploadSync = clientRuntime
  .atom(
    Effect.flatMap(
      Effect.serviceOption(SessionUploads),
      Option.match({
        onNone: () => Effect.never,
        onSome: (uploads) =>
          uploads.sync((uploaded) =>
            Effect.flatMap(savedPlanShown, (shown) =>
              Reactivity.invalidate([
                ...(uploaded > 0 ? uploadedSessionKeys : pendingSessionKeys),
                ...(shown ? savedPlanReactivity : []),
              ]),
            ),
          ),
      }),
    ),
  )
  .pipe(Atom.keepAlive);

export const finishStrengthSession = clientRuntime
  .fn((session: NewStrengthSession) =>
    Effect.flatMap(
      Effect.serviceOption(SessionUploads),
      Option.match({
        onNone: () =>
          TrainingClient.use((client) => client.logStrengthSession(session)).pipe(
            Effect.map((logged): SessionUpload => SessionUpload.Logged({ session: logged })),
          ),
        onSome: (uploads) => uploads.finish(session),
      }),
    ).pipe(
      Effect.tap((upload) =>
        Reactivity.invalidate(
          SessionUpload.$is("Logged")(upload) ? uploadedSessionKeys : pendingSessionKeys,
        ),
      ),
    ),
  )
  .pipe(Atom.keepAlive);

const nothingPending: ReadonlyArray<PendingSessionWrite> = [];

export const pendingSessionWrites = clientRuntime
  .atom(
    Effect.flatMap(
      Effect.serviceOption(TrainingLocalStore),
      Option.match({
        onNone: () => Effect.succeed(nothingPending),
        onSome: (store) => Effect.mapError(store.listPendingSessionWrites, fromStorage),
      }),
    ),
  )
  .pipe(Atom.withReactivity(pendingSessionKeys));

export const removePendingSession = clientRuntime.fn(
  (seq: number) =>
    Effect.flatMap(
      Effect.serviceOption(TrainingLocalStore),
      Option.match({
        onNone: () => Effect.void,
        onSome: (store) => Effect.mapError(store.removePendingSessionWrite(seq), fromStorage),
      }),
    ),
  { reactivityKeys: pendingSessionKeys },
);

const isInTab: Record<ExerciseTab, (exercise: Exercise) => boolean> = {
  recent: ({ lastUsedAt }) => lastUsedAt !== null,
  favourites: ({ favourite }) => favourite,
  all: () => true,
  custom: ({ builtIn }) => !builtIn,
  unmapped: ({ garminExerciseName }) => garminExerciseName === null,
};

const byLastUsedDescending = Order.flip(
  Order.mapInput(Order.Number, ({ lastUsedAt }: Exercise) =>
    lastUsedAt === null ? Number.NEGATIVE_INFINITY : DateTime.toEpochMillis(lastUsedAt),
  ),
);

const searchOnline = ({ query, tab, muscleGroup, equipment, limit }: ExerciseSearch) =>
  TrainingClient.use((client) =>
    client.listExercises({ query: query.trim() || undefined, muscleGroup, equipment }),
  ).pipe(
    Effect.map((found) => {
      const matching = found.filter(isInTab[tab]);
      const ordered = tab === "recent" ? Arr.sort(matching, byLastUsedDescending) : matching;

      return ordered.slice(0, limit);
    }),
  );

export const exerciseSearch = Atom.family((search: ExerciseSearch) =>
  clientRuntime
    .atom((get) => {
      get(exercises);

      return Effect.flatMap(
        Effect.serviceOption(TrainingLocalStore),
        Option.match({
          onNone: () => searchOnline(search),
          onSome: (store) => Effect.mapError(store.searchLocalExercises(search), fromStorage),
        }),
      );
    })
    .pipe(Atom.withReactivity([...trainingReactivity, ...pendingSessionKeys])),
);
