import { clientRuntime } from "@body-os/client-runtime/atom-runtime";
import type { Connectivity } from "@body-os/client-runtime/connectivity";
import {
  exercises,
  strengthSessionReactivity,
  TrainingClient,
  trainingReactivity,
} from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { Effect, Option } from "effect";
import type { Layer } from "effect";
import { Atom, Reactivity } from "effect/reactivity";

import { fromStorage, SessionUpload, SessionUploads } from "./session-uploads.ts";
import { TrainingLocalStore } from "./training-sqlite.ts";
import type { ExerciseSearch, ExerciseTab, PendingSessionWrite } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";

export type PhoneTrainingStorage = (
  owner: string,
) => Layer.Layer<TrainingLocalStore | Connectivity, TrainingStorageError>;

export const phoneTrainingStorage = Atom.make<PhoneTrainingStorage | undefined>(undefined).pipe(
  Atom.keepAlive,
);

const pendingSessionKeys = ["training-pending-sessions"] as const;

const uploadedSessionKeys = [...strengthSessionReactivity, ...pendingSessionKeys];

export const sessionUploadSync = clientRuntime
  .atom(
    Effect.flatMap(
      Effect.serviceOption(SessionUploads),
      Option.match({
        onNone: () => Effect.never,
        onSome: (uploads) =>
          uploads.sync((uploaded) =>
            Reactivity.invalidate(uploaded > 0 ? uploadedSessionKeys : pendingSessionKeys),
          ),
      }),
    ),
  )
  .pipe(Atom.keepAlive);

export const finishStrengthSession = clientRuntime.fn((session: NewStrengthSession) =>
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
);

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

const isInTab: Record<ExerciseTab, (exercise: Exercise) => boolean> = {
  recent: () => false,
  favourites: ({ favourite }) => favourite,
  all: () => true,
  custom: ({ builtIn }) => !builtIn,
  unmapped: ({ garminExerciseName }) => garminExerciseName === null,
};

const searchOnline = ({ query, tab, muscleGroup, equipment, limit }: ExerciseSearch) =>
  TrainingClient.use((client) =>
    client.listExercises({ query: query.trim() || undefined, muscleGroup, equipment }),
  ).pipe(Effect.map((found) => found.filter(isInTab[tab]).slice(0, limit)));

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
