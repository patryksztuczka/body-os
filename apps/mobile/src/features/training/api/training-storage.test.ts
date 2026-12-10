import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient } from "@body-os/client-runtime/body";
import { Connectivity } from "@body-os/client-runtime/connectivity";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import { McpClientDirectory, SignInMethodsClient } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import { TelemetryClient } from "@body-os/client-runtime/telemetry";
import {
  exercises,
  TrainingClient,
  TrainingUnavailableError,
  weekTrainingLoad,
} from "@body-os/client-runtime/training";
import type { TrainingClientApi } from "@body-os/client-runtime/training";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { TemplateId } from "@body-os/domain/training/template";
import {
  ExerciseNotFoundError,
  TemplateNotFoundError,
} from "@body-os/domain/training/training.errors";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Duration, Effect, Layer, Option, Ref, Stream, SubscriptionRef } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";

import type { SqliteDatabase } from "../../../shared/sqlite.ts";
import { phoneDatabase } from "../../../shared/testing/phone-database.ts";
import { addExercise, adHocSession } from "../session-draft.ts";
import {
  bench,
  catalog,
  row,
  squat,
  today,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { activeSession, activeSessionStorage } from "./active-session.atoms.ts";
import { layerSqlite } from "./training-sqlite.ts";
import {
  exerciseSearch,
  finishStrengthSession,
  pendingSessionWrites,
  sessionUploadSync,
} from "./training-storage.atoms.ts";
import { layerWithTrainingStorage } from "./training-storage.ts";

const startedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const benchSession: NewStrengthSession = {
  day: today,
  startedAt,
  endedAt: DateTime.makeUnsafe("2026-12-06T08:00:00.000Z"),
  exercises: [{ exerciseId: bench.id, sets: [{ load: 80, reps: 8 }] }],
};

const templateId = TemplateId.make("00000000-0000-4000-9000-000000000001");

const down = new TrainingUnavailableError({ reason: "connection refused" });

type Outage = "none" | "down" | "losesReply";

type Memory = ReturnType<typeof trainingInMemory>;

type Log = TrainingClientApi["logStrengthSession"];

const logIn = (memory: Memory): Log =>
  memory.training.logStrengthSession ?? (() => Effect.fail(down));

const withoutTemplates =
  (memory: Memory): Log =>
  (session) =>
    session.templateId === undefined
      ? logIn(memory)(session)
      : Effect.fail(new TemplateNotFoundError({ id: session.templateId }));

const setUp = Effect.fnUntraced(function* (logWith: (memory: Memory) => Log = logIn) {
  const keptOpen: SqliteDatabase = { ...phoneDatabase(), closeAsync: async () => undefined };
  const network = yield* SubscriptionRef.make(true);
  const outage = yield* Ref.make<Outage>("none");
  const memory = trainingInMemory();
  const log = logWith(memory);
  const testServices = yield* Effect.context<never>();

  const reachable = Effect.flatMap(Ref.get(outage), (now) =>
    now === "down" ? Effect.fail(down) : Effect.void,
  );

  const api: Partial<TrainingClientApi> = {
    ...memory.training,
    listExercises: () => Effect.as(reachable, catalog),
    getTrainingLoad: (day) =>
      Effect.andThen(reachable, memory.training.getTrainingLoad?.(day) ?? Effect.fail(down)),
    logStrengthSession: (session) =>
      Effect.gen(function* () {
        yield* reachable;

        const logged = yield* log(session);

        if ((yield* Ref.get(outage)) !== "losesReply") return logged;

        yield* Ref.set(outage, "none");

        return yield* down;
      }),
  };

  const online = Layer.mergeAll(
    Layer.succeedContext(testServices),
    Layer.mock(TrainingClient, api),
    Layer.mock(BodyClient, {}),
    Layer.mock(CheckIns, {}),
    Layer.mock(Drinks, {}),
    Layer.mock(DiagnosticsClient, {}),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(TelemetryClient, {}),
    Layer.mock(NutritionClient, {}),
  );

  const phone = Layer.mergeAll(
    layerSqlite(Effect.succeed(keptOpen)),
    Layer.succeed(Connectivity, Connectivity.of({ online: SubscriptionRef.changes(network) })),
  );

  const launch = Effect.acquireRelease(
    Effect.sync(() => {
      const registry = AtomRegistry.make({
        initialValues: [Atom.initialValue(clientLayer, layerWithTrainingStorage(online, phone))],
      });

      registry.mount(activeSessionStorage);
      registry.mount(sessionUploadSync);

      return registry;
    }),
    (registry) => Effect.sync(() => registry.dispose()),
  );

  const goOffline = Effect.andThen(Ref.set(outage, "down"), SubscriptionRef.set(network, false));

  const goOnline = Effect.andThen(Ref.set(outage, "none"), SubscriptionRef.set(network, true));

  return { outage, memory, launch, keptOpen, goOffline, goOnline };
});

const finish = (registry: AtomRegistry.AtomRegistry, session = benchSession) =>
  Effect.gen(function* () {
    registry.mount(finishStrengthSession);
    registry.set(finishStrengthSession, session);

    return yield* AtomRegistry.getResult(registry, finishStrengthSession, {
      suspendOnWaiting: true,
    });
  });

const pendingOnce = (registry: AtomRegistry.AtomRegistry, count: number) =>
  AtomRegistry.toStreamResult(registry, pendingSessionWrites).pipe(
    Stream.filter((pending) => pending.length === count),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

describe("a Strength Session finished on the phone", () => {
  it.effect("is logged at once when the api answers", () =>
    Effect.gen(function* () {
      const { memory, launch } = yield* setUp();
      const registry = yield* launch;

      assert.strictEqual((yield* finish(registry))._tag, "Logged");
      assert.deepStrictEqual(memory.logged, [benchSession]);
    }),
  );

  it.effect("waits on the phone without a network, survives a restart and is sent once", () =>
    Effect.gen(function* () {
      const { outage, memory, launch, goOffline, goOnline } = yield* setUp();

      yield* goOffline;

      const offline = yield* launch;

      assert.strictEqual((yield* finish(offline))._tag, "Queued");
      yield* pendingOnce(offline, 1);
      offline.dispose();

      const relaunched = yield* launch;

      yield* pendingOnce(relaunched, 1);
      assert.deepStrictEqual(memory.logged, []);

      yield* Ref.set(outage, "none");
      relaunched.mount(weekTrainingLoad(today));

      const before = yield* AtomRegistry.getResult(relaunched, weekTrainingLoad(today));

      assert.deepStrictEqual(before.recentSessions, []);

      yield* goOnline;
      yield* pendingOnce(relaunched, 0);

      const after = yield* AtomRegistry.getResult(relaunched, weekTrainingLoad(today), {
        suspendOnWaiting: true,
      });

      assert.deepStrictEqual(memory.logged, [benchSession]);
      assert.strictEqual(after.recentSessions.length, 1);
    }),
  );

  it.effect("is not logged twice when the api stored it and its answer was lost", () =>
    Effect.gen(function* () {
      const { outage, memory, launch } = yield* setUp();
      const registry = yield* launch;

      yield* Ref.set(outage, "losesReply");
      assert.strictEqual((yield* finish(registry))._tag, "Queued");
      yield* pendingOnce(registry, 0);

      assert.strictEqual(memory.logged.length, 1);
    }),
  );

  it.effect("is tried again while the api is down, with the reason kept", () =>
    Effect.gen(function* () {
      const { outage, memory, launch } = yield* setUp();
      const registry = yield* launch;

      yield* Ref.set(outage, "down");
      yield* finish(registry);

      const failed = yield* AtomRegistry.toStreamResult(registry, pendingSessionWrites).pipe(
        Stream.filter(([first]) => first !== undefined && Option.isSome(first.lastError)),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
      );

      assert.deepStrictEqual(failed[0]?.lastError, Option.some("connection refused"));

      yield* Ref.set(outage, "none");
      yield* TestClock.adjust(Duration.minutes(2));
      yield* pendingOnce(registry, 0);

      assert.strictEqual(memory.logged.length, 1);
    }),
  );

  it.effect("is sent without a Template deleted in the meantime", () =>
    Effect.gen(function* () {
      const { memory, launch, goOffline, goOnline } = yield* setUp(withoutTemplates);

      yield* goOffline;

      const registry = yield* launch;

      yield* finish(registry, { ...benchSession, templateId });
      yield* goOnline;
      yield* pendingOnce(registry, 0);

      assert.deepStrictEqual(memory.logged, [benchSession]);
    }),
  );

  it.effect("is logged at once without a Template deleted during it", () =>
    Effect.gen(function* () {
      const { memory, launch } = yield* setUp(withoutTemplates);
      const registry = yield* launch;

      assert.strictEqual((yield* finish(registry, { ...benchSession, templateId }))._tag, "Logged");
      assert.deepStrictEqual(memory.logged, [benchSession]);
    }),
  );

  it.effect("the api refuses stays queued and does not hold up the next one", () =>
    Effect.gen(function* () {
      const { memory, launch, goOffline, goOnline } = yield* setUp(
        (stored) => (session) =>
          session.exercises[0]?.exerciseId === bench.id
            ? Effect.fail(new ExerciseNotFoundError({ id: bench.id }))
            : logIn(stored)(session),
      );

      const squatSession: NewStrengthSession = {
        ...benchSession,
        startedAt: DateTime.makeUnsafe("2026-12-06T07:30:00.000Z"),
        exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
      };

      yield* goOffline;

      const registry = yield* launch;

      yield* finish(registry);
      yield* finish(registry, squatSession);
      yield* pendingOnce(registry, 2);
      yield* goOnline;

      const [left] = yield* pendingOnce(registry, 1);

      assert.deepStrictEqual(memory.logged, [squatSession]);
      assert.deepStrictEqual(left?.session, benchSession);
      assert.deepStrictEqual(left?.lastError, Option.some("ExerciseNotFoundError"));
    }),
  );

  it.effect("the api refuses at once is not queued", () =>
    Effect.gen(function* () {
      const { launch } = yield* setUp(
        () => () => Effect.fail(new ExerciseNotFoundError({ id: bench.id })),
      );

      const registry = yield* launch;
      const error = yield* Effect.flip(finish(registry));

      assert.strictEqual(error._tag, "ExerciseNotFoundError");
      yield* pendingOnce(registry, 0);
    }),
  );
});

describe("the Strength Session in progress", () => {
  const saved = (db: SqliteDatabase, count: number) =>
    Effect.promise(() => db.getAllAsync("SELECT id FROM active_workout_draft", [])).pipe(
      Effect.repeat({ until: (rows) => rows.length === count }),
    );

  const opened = (registry: AtomRegistry.AtomRegistry) =>
    AtomRegistry.toStream(registry, activeSession).pipe(
      Stream.filter(Option.isSome),
      Stream.runHead,
      Effect.map(Option.flatten),
    );

  it.effect("comes back after the app is killed and is gone once it is finished", () =>
    Effect.gen(function* () {
      const { launch, keptOpen } = yield* setUp();
      const draft = addExercise(adHocSession(startedAt), bench);
      const killed = yield* launch;

      yield* pendingOnce(killed, 0);
      killed.set(activeSession, Option.some(adHocSession(startedAt)));
      killed.set(activeSession, Option.some(draft));
      yield* saved(keptOpen, 1);
      yield* pendingOnce(killed, 0);
      killed.dispose();

      const relaunched = yield* launch;

      assert.deepStrictEqual(yield* opened(relaunched), Option.some(draft));

      relaunched.set(activeSession, Option.none());
      yield* saved(keptOpen, 0);
    }),
  );
});

describe("the Exercise Catalog on the phone", () => {
  const searched = (registry: AtomRegistry.AtomRegistry, query: string) =>
    AtomRegistry.toStreamResult(registry, exerciseSearch({ query, tab: "all" })).pipe(
      Stream.filter((found) => found.length > 0),
      Stream.runHead,
      Effect.map(Option.getOrThrow),
      Effect.map((found) => found.map(({ id }) => id)),
    );

  it.effect("answers from the last saved copy when the app starts without a network", () =>
    Effect.gen(function* () {
      const { outage, launch } = yield* setUp();
      const online = yield* launch;

      assert.deepStrictEqual(yield* searched(online, "przysiad"), [squat.id]);
      online.dispose();

      yield* Ref.set(outage, "down");

      const offline = yield* launch;

      offline.mount(exercises);

      const found = yield* AtomRegistry.getResult(offline, exercises);

      assert.strictEqual(found.length, catalog.length);
      assert.deepStrictEqual(yield* searched(offline, "wioslowanie"), [row.id]);
    }),
  );

  it.effect("is unavailable when there is no network and no saved copy", () =>
    Effect.gen(function* () {
      const { outage, launch } = yield* setUp();

      yield* Ref.set(outage, "down");

      const registry = yield* launch;

      registry.mount(exercises);

      const error = yield* Effect.flip(AtomRegistry.getResult(registry, exercises));

      assert.strictEqual(error._tag, "TrainingUnavailableError");
    }),
  );

  it.effect("lists what was just trained as recent, even while it waits to be sent", () =>
    Effect.gen(function* () {
      const { launch, goOffline } = yield* setUp();
      const registry = yield* launch;
      const recent = exerciseSearch({ query: "", tab: "recent" });

      assert.strictEqual(exerciseSearch({ query: "", tab: "recent" }), recent);

      yield* searched(registry, "wyciskanie");
      registry.mount(recent);
      assert.deepStrictEqual(yield* AtomRegistry.getResult(registry, recent), []);

      yield* goOffline;
      yield* finish(registry);

      const listed = yield* AtomRegistry.toStreamResult(registry, recent).pipe(
        Stream.filter((found) => found.length > 0),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
      );

      assert.deepStrictEqual(
        listed.map(({ id }) => id),
        [bench.id],
      );
    }),
  );
});
