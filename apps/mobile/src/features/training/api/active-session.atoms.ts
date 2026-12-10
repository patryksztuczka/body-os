import { clientRuntime } from "@body-os/client-runtime/atom-runtime";
import { Effect, Option, Stream } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import type { SessionDraft } from "../session-draft.ts";
import type { SessionUpload } from "./session-uploads.ts";
import { TrainingLocalStore } from "./training-sqlite.ts";
import type { TrainingLocalStoreApi } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";

export const activeSession = Atom.make<Option.Option<SessionDraft>>(Option.none()).pipe(
  Atom.keepAlive,
);

export const finishedSession = Atom.make<Option.Option<SessionUpload>>(Option.none()).pipe(
  Atom.keepAlive,
);

const warned = <A>(effect: Effect.Effect<A, TrainingStorageError>, otherwise: A) =>
  Effect.catchTag(effect, "TrainingStorageError", ({ operation }) =>
    Effect.as(Effect.logWarning("training storage failed", { operation }), otherwise),
  );

const keepOnPhone = Effect.fnUntraced(function* (store: TrainingLocalStoreApi) {
  const registry = yield* AtomRegistry.AtomRegistry;
  const saved = yield* warned(store.loadActiveDraft, Option.none());

  registry.update(activeSession, (current) => Option.orElse(current, () => saved));

  yield* AtomRegistry.toStream(registry, activeSession).pipe(
    Stream.dropWhile(Option.isNone),
    Stream.buffer({ capacity: 1, strategy: "sliding" }),
    Stream.runForEach((draft) =>
      warned(
        Option.match(draft, {
          onNone: () => store.clearActiveDraft,
          onSome: store.saveActiveDraft,
        }),
        undefined,
      ),
    ),
  );
});

export const activeSessionStorage = clientRuntime
  .atom(
    Effect.flatMap(
      Effect.serviceOption(TrainingLocalStore),
      Option.match({ onNone: () => Effect.void, onSome: keepOnPhone }),
    ),
  )
  .pipe(Atom.keepAlive);
