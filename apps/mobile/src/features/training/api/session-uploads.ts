import { Connectivity } from "@body-os/client-runtime/connectivity";
import { TrainingClient, TrainingUnavailableError } from "@body-os/client-runtime/training";
import type { TrainingClientApi, TrainingClientError } from "@body-os/client-runtime/training";
import type {
  NewStrengthSession,
  StrengthSession,
} from "@body-os/domain/training/strength-session";
import type {
  ExerciseNotFoundError,
  PlannedWorkoutNotFoundError,
  TemplateNotFoundError,
} from "@body-os/domain/training/training.errors";
import {
  Array as Arr,
  Context,
  Data,
  DateTime,
  Duration,
  Effect,
  Layer,
  Match,
  Option,
  Predicate,
  Queue,
  Ref,
  Result,
  Stream,
  Struct,
} from "effect";

import { TrainingLocalStore } from "./training-sqlite.ts";
import type { TrainingLocalStoreApi } from "./training-sqlite.ts";
import type { TrainingStorageError } from "./training-storage.errors.ts";

export type SessionUpload = Data.TaggedEnum<{
  Logged: { readonly session: StrengthSession };
  Queued: { readonly session: NewStrengthSession };
}>;

export const SessionUpload = Data.taggedEnum<SessionUpload>();

type LogError =
  | ExerciseNotFoundError
  | TemplateNotFoundError
  | PlannedWorkoutNotFoundError
  | TrainingClientError;

export interface SessionUploadsApi {
  readonly finish: (session: NewStrengthSession) => Effect.Effect<SessionUpload, LogError>;
  readonly sync: <R>(
    onFlushed: (uploaded: number) => Effect.Effect<void, never, R>,
  ) => Effect.Effect<never, never, R>;
}

export class SessionUploads extends Context.Service<SessionUploads, SessionUploadsApi>()(
  "body-os/mobile/training/SessionUploads",
) {}

const SEND_TIMEOUT = Duration.seconds(10);

const RETRY_FIRST = Duration.seconds(2);

const RETRY_DOUBLINGS_MAX = 5;

const retryDelay = (failures: number) =>
  Duration.times(RETRY_FIRST, 2 ** Math.min(failures - 1, RETRY_DOUBLINGS_MAX));

export const fromStorage = ({ operation }: TrainingStorageError) =>
  new TrainingUnavailableError({ reason: `The phone could not ${operation}.` });

export const answeredInTime = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.timeoutOrElse(effect, {
    duration: SEND_TIMEOUT,
    orElse: () =>
      Effect.fail(new TrainingUnavailableError({ reason: "The api did not answer in time." })),
  });

const findLogged = (client: TrainingClientApi, { day, startedAt }: NewStrengthSession) =>
  startedAt === undefined
    ? Effect.succeedNone
    : answeredInTime(client.getTrainingLoad(Option.some(day))).pipe(
        Effect.map(({ recentSessions }) =>
          Arr.findFirst(
            recentSessions,
            (logged) =>
              logged.startedAt !== null && DateTime.Equivalence(logged.startedAt, startedAt),
          ),
        ),
      );

const logWithoutLostPlans = (
  client: TrainingClientApi,
  session: NewStrengthSession,
): Effect.Effect<StrengthSession, LogError> =>
  answeredInTime(client.logStrengthSession(session)).pipe(
    Effect.catchTags({
      TemplateNotFoundError: () =>
        logWithoutLostPlans(client, Struct.omit(session, ["templateId"])),
      PlannedWorkoutNotFoundError: () =>
        logWithoutLostPlans(client, Struct.omit(session, ["plannedWorkoutId"])),
    }),
  );

const logOnce = (client: TrainingClientApi, session: NewStrengthSession) =>
  Effect.flatMap(
    findLogged(client, session),
    Option.match({
      onNone: () => logWithoutLostPlans(client, session),
      onSome: Effect.succeed,
    }),
  );

const reasonOf = (error: LogError) =>
  Match.value(error).pipe(
    Match.tag("TrainingUnavailableError", ({ reason }) => reason),
    Match.orElse(({ _tag }) => _tag),
  );

const isTransient = (error: LogError) =>
  Predicate.isTagged(error, "TrainingUnavailableError") ||
  Predicate.isTagged(error, "UnauthorizedError");

export const flushPendingSessionWrites = Effect.fnUntraced(function* (
  client: TrainingClientApi,
  store: TrainingLocalStoreApi,
) {
  let uploaded = 0;

  for (const { seq, session } of yield* store.listPendingSessionWrites) {
    const sent = yield* Effect.result(logOnce(client, session));

    if (Result.isSuccess(sent)) {
      yield* store.removePendingSessionWrite(seq);
      uploaded += 1;
    } else {
      yield* store.recordPendingSessionWriteError(seq, reasonOf(sent.failure));

      if (isTransient(sent.failure)) return { uploaded, stalled: true };
    }
  }

  return { uploaded, stalled: false };
});

export const SessionUploadsLayer = Layer.effect(
  SessionUploads,
  Effect.gen(function* () {
    const client = yield* TrainingClient;
    const store = yield* TrainingLocalStore;
    const connectivity = yield* Connectivity;
    const connected = yield* Ref.make(true);
    const wakeups = yield* Queue.sliding<void>(1);

    yield* connectivity.online.pipe(
      Stream.runForEach((online) =>
        Effect.andThen(
          Ref.set(connected, online),
          online ? Queue.offer(wakeups, undefined) : Effect.void,
        ),
      ),
      Effect.forkScoped,
    );

    const queue = (session: NewStrengthSession) =>
      Effect.gen(function* () {
        yield* store.enqueueSessionWrite(session);
        yield* store
          .markExercisesUsed(
            session.exercises.map(({ exerciseId }) => exerciseId),
            session.endedAt ?? (yield* DateTime.now),
          )
          .pipe(Effect.ignore);
        yield* Queue.offer(wakeups, undefined);

        return SessionUpload.Queued({ session });
      }).pipe(Effect.mapError(fromStorage));

    const finish = (session: NewStrengthSession) =>
      Effect.gen(function* () {
        if (!(yield* Ref.get(connected))) return yield* queue(session);

        return yield* logOnce(client, session).pipe(
          Effect.map((logged): SessionUpload => SessionUpload.Logged({ session: logged })),
          Effect.catchTags({
            TrainingUnavailableError: () => queue(session),
            TrainingProtocolError: () => queue(session),
          }),
        );
      });

    const flush = Effect.gen(function* () {
      if (!(yield* Ref.get(connected))) return { uploaded: 0, stalled: false };

      return yield* flushPendingSessionWrites(client, store);
    }).pipe(
      Effect.catchTag("TrainingStorageError", ({ operation }) =>
        Effect.as(Effect.logWarning("training storage failed", { operation }), {
          uploaded: 0,
          stalled: true,
        }),
      ),
    );

    const sync: SessionUploadsApi["sync"] = (onFlushed) =>
      Effect.gen(function* () {
        let failures = 0;

        while (true) {
          const { uploaded, stalled } = yield* flush;

          yield* onFlushed(uploaded);
          failures = stalled ? failures + 1 : 0;

          yield* stalled
            ? Effect.raceFirst(Queue.take(wakeups), Effect.sleep(retryDelay(failures)))
            : Queue.take(wakeups);
        }
      });

    return SessionUploads.of({ finish, sync });
  }),
);
