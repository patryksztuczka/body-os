import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient } from "@body-os/client-runtime/body";
import { Connectivity } from "@body-os/client-runtime/connectivity";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import { McpClientDirectory, SignInMethodsClient } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import { TelemetryClient } from "@body-os/client-runtime/telemetry";
import {
  confirmWorkoutDraft,
  exercises,
  plannedWorkouts,
  templates,
  TrainingClient,
  TrainingProtocolError,
  TrainingUnavailableError,
  updateStrengthSession,
  weekTrainingLoad,
} from "@body-os/client-runtime/training";
import type { TrainingClientApi } from "@body-os/client-runtime/training";
import { Exercise } from "@body-os/domain/training/exercise";
import type { NewStrengthSession } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateId, TemplateName } from "@body-os/domain/training/template";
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
  plannedWorkoutOf,
  row,
  squat,
  strengthSessionOf,
  templateOf,
  today,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { activeSession, activeSessionStorage } from "./active-session.atoms.ts";
import { layerSqlite } from "./training-sqlite.ts";
import {
  exerciseSearch,
  finishStrengthSession,
  pendingSessionWrites,
  removePendingSession,
  sessionUploadSync,
  showsSavedPlan,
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

type Outage = "none" | "down" | "losesReply" | "garblesReply";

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

const garbled = new TrainingProtocolError({ reason: "expected a string" });

const setUp = Effect.fnUntraced(function* (
  logWith: (memory: Memory) => Log = logIn,
  stored: Parameters<typeof trainingInMemory>[0] = {},
) {
  const keptOpen: SqliteDatabase = { ...phoneDatabase(), closeAsync: async () => undefined };
  const network = yield* SubscriptionRef.make(true);
  const outage = yield* Ref.make<Outage>("none");
  const memory = trainingInMemory(stored);
  const log = logWith(memory);
  const testServices = yield* Effect.context<never>();

  const reachable = Effect.flatMap(Ref.get(outage), (now) =>
    now === "down" ? Effect.fail(down) : Effect.void,
  );

  const api: Partial<TrainingClientApi> = {
    ...memory.training,
    listExercises: () => Effect.as(reachable, catalog),
    listTemplates: Effect.andThen(reachable, memory.training.listTemplates ?? Effect.fail(down)),
    listPlannedWorkouts: (from, to) =>
      Effect.andThen(
        reachable,
        memory.training.listPlannedWorkouts?.(from, to) ?? Effect.fail(down),
      ),
    getTrainingLoad: (day) =>
      Effect.andThen(reachable, memory.training.getTrainingLoad?.(day) ?? Effect.fail(down)),
    logStrengthSession: (session) =>
      Effect.gen(function* () {
        yield* reachable;

        const logged = yield* log(session);

        const fault = yield* Ref.getAndSet(outage, "none");

        if (fault === "losesReply") return yield* down;

        if (fault === "garblesReply") return yield* garbled;

        return logged;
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

  it.effect.each(["losesReply", "garblesReply"] as const)(
    "is not logged twice when the api stored it and %s",
    (fault) =>
      Effect.gen(function* () {
        const { outage, memory, launch } = yield* setUp();
        const registry = yield* launch;

        yield* Ref.set(outage, fault);
        assert.strictEqual((yield* finish(registry))._tag, "Queued");
        yield* pendingOnce(registry, 0);

        assert.strictEqual(memory.logged.length, 1);
      }),
  );

  it.effect("is not logged twice when the app was killed right after the api stored it", () =>
    Effect.gen(function* () {
      const { memory, launch } = yield* setUp();
      const killed = yield* launch;

      yield* finish(killed);
      killed.dispose();

      const upload = yield* finish(yield* launch);

      assert.strictEqual(upload._tag, "Logged");
      assert.strictEqual(memory.logged.length, 1);
    }),
  );

  it.effect("the api cannot make sense of does not hold up the next one and can be removed", () =>
    Effect.gen(function* () {
      const { memory, launch, goOffline, goOnline } = yield* setUp(
        (inMemory) => (session) =>
          session.exercises[0]?.exerciseId === bench.id
            ? Effect.fail(garbled)
            : logIn(inMemory)(session),
      );

      const rowSession: NewStrengthSession = {
        ...benchSession,
        startedAt: DateTime.makeUnsafe("2026-12-06T07:30:00.000Z"),
        exercises: [{ exerciseId: row.id, sets: [{ load: 60, reps: 10 }] }],
      };

      yield* goOffline;

      const registry = yield* launch;

      yield* finish(registry);
      yield* finish(registry, rowSession);
      yield* pendingOnce(registry, 2);
      yield* goOnline;

      const [left] = yield* pendingOnce(registry, 1);

      assert.deepStrictEqual(memory.logged, [rowSession]);
      assert.deepStrictEqual(left?.lastError, Option.some("TrainingProtocolError"));

      registry.mount(removePendingSession);
      registry.set(removePendingSession, left?.seq ?? 0);
      yield* pendingOnce(registry, 0);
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

describe("the plan on the phone", () => {
  const target = TemplateExercise.make({
    exerciseId: bench.id,
    targetSets: 3,
    targetRepsMin: 6,
    targetRepsMax: 8,
    targetRir: 2,
  });

  const plan = {
    templates: [templateOf(templateId, { name: TemplateName.make("Góra A"), exercises: [target] })],
    plannedWorkouts: [
      plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
        title: "Góra A",
        exercises: [{ ...target, suggestedLoadKg: 82.5 }],
      }),
    ],
  };

  const range = plannedWorkouts(`${today}:${today}`);

  const read = (registry: AtomRegistry.AtomRegistry) => {
    registry.mount(templates);
    registry.mount(range);

    return Effect.all([
      AtomRegistry.getResult(registry, templates, { suspendOnWaiting: true }),
      AtomRegistry.getResult(registry, range, { suspendOnWaiting: true }),
    ]);
  };

  const savedPlanIs = (registry: AtomRegistry.AtomRegistry, shown: boolean) =>
    AtomRegistry.toStreamResult(registry, showsSavedPlan).pipe(
      Stream.filter((now) => now === shown),
      Stream.runHead,
    );

  it.effect("is the last saved one without a network and fresh again once it is back", () =>
    Effect.gen(function* () {
      const { launch, goOffline, goOnline } = yield* setUp(logIn, plan);
      const online = yield* launch;

      yield* read(online);
      yield* savedPlanIs(online, false);
      online.dispose();
      yield* goOffline;

      const offline = yield* launch;

      assert.deepStrictEqual(yield* read(offline), [plan.templates, plan.plannedWorkouts]);
      yield* savedPlanIs(offline, true);

      yield* goOnline;
      yield* savedPlanIs(offline, false);
    }),
  );

  it.effect("is unavailable when there is no network and no saved copy", () =>
    Effect.gen(function* () {
      const { launch, goOffline } = yield* setUp(logIn, plan);

      yield* goOffline;

      const error = yield* Effect.flip(read(yield* launch));

      assert.strictEqual(error._tag, "TrainingUnavailableError");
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

  it.effect("marks Exercises as recent when a Workout Draft is confirmed online", () =>
    Effect.gen(function* () {
      const draft = strengthSessionOf("00000000-0000-4000-a000-000000000031", {
        day: today,
        status: "draft",
        source: "garmin",
        endedAt: DateTime.makeUnsafe("2026-12-06T09:00:00.000Z"),
        exercises: [
          { exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: null }] },
        ],
      });

      const { launch } = yield* setUp(logIn, { drafts: [draft] });
      const registry = yield* launch;
      const recent = exerciseSearch({ query: "", tab: "recent" });

      yield* searched(registry, "przysiad");
      registry.mount(recent);
      assert.deepStrictEqual(yield* AtomRegistry.getResult(registry, recent), []);

      registry.mount(confirmWorkoutDraft);
      registry.set(confirmWorkoutDraft, {
        id: draft.id,
        exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
      });
      yield* AtomRegistry.getResult(registry, confirmWorkoutDraft, { suspendOnWaiting: true });

      const listed = yield* AtomRegistry.toStreamResult(registry, recent).pipe(
        Stream.filter((found) => found.length > 0),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
      );

      assert.deepStrictEqual(
        listed.map(({ id }) => id),
        [squat.id],
      );
    }),
  );

  it.effect("marks Exercises as recent when a Strength Session is updated online", () =>
    Effect.gen(function* () {
      const existing = strengthSessionOf("00000000-0000-4000-a000-000000000041", {
        day: today,
        endedAt: DateTime.makeUnsafe("2026-12-06T09:30:00.000Z"),
        exercises: [
          { exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: null }] },
        ],
      });

      const { launch } = yield* setUp(logIn, { sessions: [existing] });
      const registry = yield* launch;
      const recent = exerciseSearch({ query: "", tab: "recent" });

      yield* searched(registry, "wioslowanie");
      registry.mount(recent);
      assert.deepStrictEqual(yield* AtomRegistry.getResult(registry, recent), []);

      registry.mount(updateStrengthSession);
      registry.set(updateStrengthSession, {
        id: existing.id,
        day: existing.day,
        exercises: [{ exerciseId: row.id, sets: [{ load: 60, reps: 10 }] }],
      });
      yield* AtomRegistry.getResult(registry, updateStrengthSession, { suspendOnWaiting: true });

      const listed = yield* AtomRegistry.toStreamResult(registry, recent).pipe(
        Stream.filter((found) => found.length > 0),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
      );

      assert.deepStrictEqual(
        listed.map(({ id }) => id),
        [row.id],
      );
    }),
  );

  it.effect("sorts recent Exercises newest first in online fallback without local storage", () =>
    Effect.gen(function* () {
      const olderBench = new Exercise(
        Object.assign({}, bench, { lastUsedAt: DateTime.makeUnsafe("2026-12-04T10:00:00.000Z") }),
      );

      const newerRow = new Exercise(
        Object.assign({}, row, { lastUsedAt: DateTime.makeUnsafe("2026-12-06T10:00:00.000Z") }),
      );

      const memory = trainingInMemory({ exercises: [olderBench, squat, newerRow] });

      const onlineOnly = Layer.mergeAll(
        Layer.mock(TrainingClient, memory.training),
        Layer.mock(BodyClient, {}),
        Layer.mock(CheckIns, {}),
        Layer.mock(Drinks, {}),
        Layer.mock(DiagnosticsClient, {}),
        Layer.mock(SignInMethodsClient, {}),
        Layer.mock(McpClientDirectory, {}),
        Layer.mock(TelemetryClient, {}),
        Layer.mock(NutritionClient, {}),
      );

      const registry = yield* Effect.acquireRelease(
        Effect.sync(() =>
          AtomRegistry.make({
            initialValues: [Atom.initialValue(clientLayer, onlineOnly)],
          }),
        ),
        (made) => Effect.sync(() => made.dispose()),
      );

      const recent = exerciseSearch({ query: "", tab: "recent" });

      registry.mount(recent);

      const listed = yield* AtomRegistry.getResult(registry, recent, { suspendOnWaiting: true });

      assert.deepStrictEqual(
        listed.map(({ id }) => id),
        [row.id, bench.id],
      );
    }),
  );
});
