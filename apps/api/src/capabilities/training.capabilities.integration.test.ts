import { AccessTokenUserNotFoundError, Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { WorkoutSyncProvider } from "@body-os/core/training";
import { PgTestLayer } from "@body-os/database/testing";
import { User, UserId } from "@body-os/domain/identity/user";
import { Exercise } from "@body-os/domain/training/exercise";
import { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { StrengthSession } from "@body-os/domain/training/strength-session";
import { TrainingSyncSettings } from "@body-os/domain/training/sync-settings";
import { Template } from "@body-os/domain/training/template";
import {
  PreviousPerformance,
  TrainingLoad,
  WorkoutConfirmation,
} from "@body-os/domain/training/training-load";
import { ExerciseWatchAlias } from "@body-os/domain/training/watch-alias";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";

import { AppLayer } from "../app.layer.ts";
import { TelemetryProviderUnused } from "../testing/app.ts";

const ORIGIN = "http://localhost:23500";

const MCP_RESOURCE = `${ORIGIN}/api/mcp`;

const PROTOCOL_VERSION = "2026-07-28";

const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

const bob = new User({ id: UserId.make("user-bob"), name: "Bob", email: "bob@example.com" });

const users = new Map([
  [`session=${alice.id}`, alice],
  [`session=${bob.id}`, bob],
]);

const epoch = DateTime.toDateUtc(DateTime.makeUnsafe(0));

const sessionFor = (user: User) => ({
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: true,
    image: null,
    createdAt: epoch,
    updatedAt: epoch,
  },
  session: {
    id: `session-${user.id}`,
    userId: user.id,
    token: `token-${user.id}`,
    expiresAt: epoch,
    createdAt: epoch,
    updatedAt: epoch,
    ipAddress: null,
    userAgent: null,
  },
});

const AuthFake = Layer.mock(Auth)({
  sessionOf: (headers) =>
    Effect.succeed(
      Option.match(Option.fromUndefinedOr(users.get(headers["cookie"] ?? "")), {
        onNone: () => null,
        onSome: sessionFor,
      }),
    ),
  mcpResourceServer: Option.some({
    resource: MCP_RESOURCE,
    accessTokenUserOf: (token: string) =>
      Effect.fromOption(Option.fromUndefinedOr(users.get(`session=${token}`))).pipe(
        Effect.mapError(() => new AccessTokenUserNotFoundError({ userId: UserId.make(token) })),
      ),
  }),
});

const SeedUsers = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    for (const user of [alice, bob]) {
      yield* sql`
        insert into "users" ("id", "name", "email", "emailVerified")
        values (${user.id}, ${user.name}, ${user.email}, true)
      `;
    }
  }),
);

const Database = SeedUsers.pipe(Layer.provideMerge(PgTestLayer));

const serve = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const { handler, dispose } = HttpRouter.toWebHandler(
    AppLayer.pipe(
      Layer.provide(WorkoutSyncProvider.layerNotConfigured),
      Layer.provide(TelemetryProviderUnused),
      Layer.provide(Layer.succeed(SqlClient.SqlClient, sql)),
      Layer.provide(SocialSignIn.layer({ github: Option.none(), google: Option.none() })),
      Layer.provide(AuthFake),
      Layer.provide(layerSubprocess().pipe(Layer.provide(NodeServices.layer))),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (request: Request) => Effect.promise(() => handler(request));
});

type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

const api = (user: User, method: string, path: string, body?: Json) =>
  new Request(`${ORIGIN}/api/training${path}`, {
    method,
    headers: {
      cookie: `session=${user.id}`,
      ...(body === undefined ? undefined : { "content-type": "application/json" }),
    },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const callTool = (user: User, name: string, args: { readonly [key: string]: Json }) =>
  new Request(MCP_RESOURCE, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": PROTOCOL_VERSION,
      "mcp-method": "tools/call",
      "mcp-name": name,
      authorization: `Bearer ${user.id}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: args,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
          "io.modelcontextprotocol/clientCapabilities": {},
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
        },
      },
    }),
  });

const lastMessage = (body: string, contentType: string | null) =>
  contentType?.startsWith("text/event-stream") === true
    ? (body
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .at(-1)
        ?.slice("data: ".length) ?? "")
    : body;

const read = <S extends Schema.Top & { readonly DecodingServices: never }>(
  schema: S,
  response: Response,
) =>
  Effect.promise(() => response.text()).pipe(
    Effect.map((body) => lastMessage(body, response.headers.get("content-type"))),
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

const ToolResult = <S extends Schema.Top>(structuredContent: S) =>
  Schema.Struct({
    result: Schema.Struct({ isError: Schema.optional(Schema.Boolean), structuredContent }),
  });

const ToolError = Schema.Struct({
  result: Schema.Struct({
    isError: Schema.Literal(true),
    content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  }),
});

const ExerciseList = Schema.Struct({ exercises: Schema.Array(Exercise) });

const TemplateList = Schema.Struct({ templates: Schema.Array(Template) });

const PlannedWorkoutList = Schema.Struct({ plannedWorkouts: Schema.Array(PlannedWorkout) });

const DraftList = Schema.Struct({ drafts: Schema.Array(StrengthSession) });

const AliasList = Schema.Struct({ aliases: Schema.Array(ExerciseWatchAlias) });

const missingId = "00000000-0000-4000-8000-0000000000ff";

const ErrorTag = Schema.Struct({ _tag: Schema.String });

const exerciseNamed = (name: string) =>
  Effect.gen(function* () {
    const send = yield* serve;
    const { exercises } = yield* read(ExerciseList, yield* send(api(alice, "GET", "/exercises")));

    return yield* Effect.fromOption(
      Option.fromUndefinedOr(exercises.find((exercise) => exercise.name === name)),
    );
  });

const squatId = exerciseNamed("Przysiad ze sztangą").pipe(Effect.map((exercise) => exercise.id));

const benchId = exerciseNamed("Wyciskanie sztangi na ławce płaskiej").pipe(
  Effect.map((exercise) => exercise.id),
);

const pushTemplate = (name: string) =>
  Effect.gen(function* () {
    const send = yield* serve;
    const bench = yield* benchId;
    const squat = yield* squatId;

    return {
      name,
      exercises: [
        { exerciseId: bench, targetSets: 3, targetRepsMin: 6, targetRepsMax: 8, targetRir: 2 },
        { exerciseId: squat, targetSets: 3, targetRepsMin: 5, targetRepsMax: 5, targetRir: null },
      ],
      send,
    };
  });

const createTemplate = (user: User, name: string) =>
  Effect.gen(function* () {
    const { send, ...body } = yield* pushTemplate(name);
    const response = yield* send(api(user, "POST", "/templates", body));

    assert.strictEqual(response.status, 201);

    return yield* read(Template, response);
  });

describe("Training capabilities", () => {
  layer(Database)((it) => {
    it.effect("lists the built-in Exercises", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const response = yield* send(api(alice, "GET", "/exercises"));
        const { exercises } = yield* read(ExerciseList, response);

        assert.strictEqual(response.status, 200);
        assert.isTrue(
          exercises.some((exercise) => exercise.builtIn && exercise.name === "Martwy ciąg"),
        );
      }),
    );

    it.effect("finds Exercises by words, popularity and limit over HttpApi and MCP", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const query = encodeURIComponent("wyciskanie sztangi");

        const found = yield* read(
          ExerciseList,
          yield* send(api(alice, "GET", `/exercises?query=${query}&popularOnly=true&limit=2`)),
        );

        const { result } = yield* read(
          ToolResult(ExerciseList),
          yield* send(
            callTool(alice, "listExercises", {
              query: "wyciskanie sztangi",
              popularOnly: true,
              limit: 2,
            }),
          ),
        );

        const refused = yield* send(api(alice, "GET", "/exercises?limit=0"));

        assert.isNotEmpty(found.exercises);
        assert.isAtMost(found.exercises.length, 2);
        assert.isTrue(
          found.exercises.every(
            ({ name, popular }) => popular && name.toLowerCase().includes("wyciskanie"),
          ),
        );
        assert.deepStrictEqual(result.structuredContent.exercises, found.exercises);
        assert.strictEqual(refused.status, 400);
      }),
    );

    it.effect("creates an Exercise and refuses its name a second time", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const body = {
          name: "Przysiad bułgarski",
          primaryMuscleGroup: "quadriceps",
          secondaryMuscleGroups: ["glutes"],
          equipment: "dumbbell",
        };

        const created = yield* send(api(alice, "POST", "/exercises", body));
        const exercise = yield* read(Exercise, created);
        const again = yield* send(api(alice, "POST", "/exercises", body));

        assert.strictEqual(created.status, 201);
        assert.isFalse(exercise.builtIn);
        assert.strictEqual(again.status, 409);
        assert.strictEqual((yield* read(ErrorTag, again))._tag, "ExerciseNameTakenError");
      }),
    );

    it.effect("creates, lists, updates and removes a Template", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const template = yield* createTemplate(alice, "Push A");
        const squat = yield* squatId;

        const updated = yield* send(
          api(alice, "PUT", `/templates/${template.id}`, {
            name: "Push B",
            exercises: [
              {
                exerciseId: squat,
                targetSets: 5,
                targetRepsMin: 3,
                targetRepsMax: 5,
                targetRir: 1,
              },
            ],
          }),
        );

        const { templates } = yield* read(
          TemplateList,
          yield* send(api(alice, "GET", "/templates")),
        );

        const removed = yield* send(api(alice, "DELETE", `/templates/${template.id}`));
        const removedAgain = yield* send(api(alice, "DELETE", `/templates/${template.id}`));

        assert.strictEqual(updated.status, 200);
        assert.deepStrictEqual(
          templates.filter((listed) => listed.id === template.id).map((listed) => listed.name),
          ["Push B"],
        );
        assert.strictEqual(removed.status, 204);
        assert.strictEqual(removedAgain.status, 404);
      }),
    );

    it.effect("refuses a Template with an Exercise outside the catalog", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const response = yield* send(
          api(alice, "POST", "/templates", {
            name: "Ghost",
            exercises: [
              {
                exerciseId: "00000000-0000-4000-8000-0000000000ff",
                targetSets: 3,
                targetRepsMin: 5,
                targetRepsMax: 5,
                targetRir: null,
              },
            ],
          }),
        );

        assert.strictEqual(response.status, 404);
        assert.strictEqual((yield* read(ErrorTag, response))._tag, "ExerciseNotFoundError");
      }),
    );

    it.effect("hides one User's Template from another", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const template = yield* createTemplate(alice, "Alice only");

        const { templates } = yield* read(TemplateList, yield* send(api(bob, "GET", "/templates")));

        const update = yield* send(
          api(bob, "PUT", `/templates/${template.id}`, {
            name: "Mine now",
            exercises: template.exercises,
          }),
        );

        assert.isFalse(templates.some((listed) => listed.id === template.id));
        assert.strictEqual(update.status, 404);
      }),
    );

    it.effect("logs a Strength Session and serves it back as previous performance", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const template = yield* createTemplate(alice, "Push C");
        const bench = yield* benchId;

        const logged = yield* send(
          api(alice, "POST", "/strength-sessions", {
            day: "2026-11-24",
            startedAt: "2026-11-24T17:00:00.000Z",
            endedAt: "2026-11-24T18:10:00.000Z",
            templateId: template.id,
            note: "Ciężko",
            exercises: [
              {
                exerciseId: bench,
                sets: [
                  { kind: "warmUp", load: 40, reps: 10 },
                  { load: 80, reps: 8, rir: 2 },
                  { load: 82.5, reps: 7, rir: 1.5 },
                ],
              },
            ],
          }),
        );

        const session = yield* read(StrengthSession, logged);

        const previous = yield* read(
          Schema.Struct({ previousPerformance: Schema.NullOr(PreviousPerformance) }),
          yield* send(api(alice, "GET", `/exercises/${bench}/previous-performance`)),
        );

        const forTemplate = yield* read(
          Schema.Struct({ previousPerformances: Schema.Array(PreviousPerformance) }),
          yield* send(api(alice, "GET", `/templates/${template.id}/previous-performance`)),
        );

        assert.strictEqual(logged.status, 201);
        assert.strictEqual(session.templateId, template.id);
        assert.strictEqual(previous.previousPerformance?.strengthSessionId, session.id);
        assert.strictEqual(previous.previousPerformance?.topE1rm, 106.7);
        assert.deepStrictEqual(
          forTemplate.previousPerformances.map((performance) => performance.exerciseId),
          [bench],
        );
      }),
    );

    it.effect("refuses a Strength Session that ends before it starts", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;

        const response = yield* send(
          api(alice, "POST", "/strength-sessions", {
            day: "2026-11-25",
            startedAt: "2026-11-25T18:00:00.000Z",
            endedAt: "2026-11-25T17:00:00.000Z",
            exercises: [{ exerciseId: squat, sets: [{ load: 100, reps: 5 }] }],
          }),
        );

        assert.strictEqual(response.status, 400);
      }),
    );

    it.effect("answers the training load of a week over HTTP", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;

        yield* send(
          api(bob, "POST", "/strength-sessions", {
            day: "2026-12-01",
            exercises: [
              {
                exerciseId: squat,
                sets: [
                  { load: 100, reps: 5, rir: 1 },
                  { load: 100, reps: 5, rir: 1 },
                ],
              },
            ],
          }),
        );
        const response = yield* send(api(bob, "GET", "/load?day=2026-12-03"));
        const load = yield* read(TrainingLoad, response);

        assert.strictEqual(response.status, 200);
        assert.strictEqual(load.weekStart, "2026-11-30");
        assert.deepStrictEqual(
          load.weeklyVolume.filter((volume) => volume.workingSets > 0),
          [
            { muscleGroup: "quadriceps", workingSets: 2 },
            { muscleGroup: "glutes", workingSets: 1 },
          ],
        );
        assert.deepStrictEqual(
          load.e1rmProgression.map((progression) => progression.points.map((point) => point.e1rm)),
          [[120]],
        );
      }),
    );

    it.effect("logs a Strength Session and reads the training load as an MCP tool", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;

        const logged = yield* read(
          ToolResult(StrengthSession),
          yield* send(
            callTool(alice, "logStrengthSession", {
              day: "2026-12-08",
              exercises: [{ exerciseId: squat, sets: [{ load: 110, reps: 3, rir: 2 }] }],
            }),
          ),
        );

        const load = yield* read(
          ToolResult(TrainingLoad),
          yield* send(callTool(alice, "getTrainingLoad", { day: "2026-12-09" })),
        );

        assert.isFalse(logged.result.isError ?? false);
        assert.strictEqual(
          load.result.structuredContent.recentSessions[0]?.id,
          logged.result.structuredContent.id,
        );
      }),
    );

    it.effect("returns ExerciseNotFoundError as an MCP tool error", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const { result } = yield* read(
          ToolError,
          yield* send(
            callTool(alice, "getPreviousPerformance", {
              exerciseId: "00000000-0000-4000-8000-0000000000ff",
            }),
          ),
        );

        assert.include(result.content.map((part) => part.text).join(""), "ExerciseNotFoundError");
      }),
    );

    it.effect("marks a favourite and refuses to map a built-in Exercise", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;
        const withoutMapping = yield* exerciseNamed("Prostowanie nóg na maszynie");

        const marked = yield* send(
          api(alice, "PUT", `/exercises/${squat}/favourite`, { favourite: true }),
        );

        const map = (id: string) =>
          send(
            api(alice, "PUT", `/exercises/${id}/garmin-mapping`, {
              garminCategory: "SQUAT",
              garminExerciseName: null,
            }),
          );

        const remapped = yield* map(squat);

        assert.strictEqual(marked.status, 200);
        assert.isTrue((yield* read(Exercise, marked)).favourite);
        assert.strictEqual(remapped.status, 409);
        assert.strictEqual((yield* read(ErrorTag, remapped))._tag, "ExerciseAlreadyMappedError");
        assert.strictEqual((yield* map(withoutMapping.id)).status, 409);
      }),
    );

    it.effect("saves, lists and removes an Exercise Alias", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;

        const saved = yield* read(
          ExerciseWatchAlias,
          yield* send(
            api(alice, "PUT", "/watch-aliases", {
              garminCategory: "SQUAT",
              garminExerciseName: null,
              exerciseId: squat,
            }),
          ),
        );

        const { aliases } = yield* read(
          AliasList,
          yield* send(api(alice, "GET", "/watch-aliases")),
        );

        const removed = yield* send(api(alice, "DELETE", `/watch-aliases/${saved.id}`));
        const removedAgain = yield* send(api(alice, "DELETE", `/watch-aliases/${saved.id}`));

        assert.deepStrictEqual(
          aliases.map((alias) => alias.id),
          [saved.id],
        );
        assert.strictEqual(removed.status, 204);
        assert.strictEqual(removedAgain.status, 404);
      }),
    );

    it.effect("plans a Template every week, then moves, edits, eases and removes it", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const template = yield* createTemplate(bob, "Plan");

        const created = yield* send(
          api(bob, "POST", "/planned-workouts", {
            day: "2027-01-04",
            templateId: template.id,
            repeat: { pattern: "weekly", until: "2027-01-18" },
          }),
        );

        const { plannedWorkouts } = yield* read(PlannedWorkoutList, created);
        const second = yield* Effect.fromOption(Option.fromUndefinedOr(plannedWorkouts[1]));
        const path = `/planned-workouts/${second.id}`;

        const moved = yield* read(
          PlannedWorkoutList,
          yield* send(
            api(bob, "POST", `${path}/reschedule`, { day: "2027-01-12", scope: "following" }),
          ),
        );

        const edited = yield* read(
          PlannedWorkoutList,
          yield* send(api(bob, "PUT", path, { title: "Lżej", exercises: [...template.exercises] })),
        );

        const eased = yield* read(
          PlannedWorkout,
          yield* send(api(bob, "POST", `${path}/recovery-adjustment`)),
        );

        const removed = yield* send(api(bob, "DELETE", `${path}?scope=following`));

        const left = yield* read(
          PlannedWorkoutList,
          yield* send(api(bob, "GET", "/planned-workouts?from=2027-01-01&to=2027-01-31")),
        );

        assert.strictEqual(created.status, 201);
        assert.deepStrictEqual(
          moved.plannedWorkouts.map((workout) => workout.day),
          ["2027-01-12", "2027-01-19"],
        );
        assert.deepStrictEqual(
          edited.plannedWorkouts.map((workout) => workout.title),
          ["Lżej"],
        );
        assert.isTrue(eased.adjustedForRecovery);
        assert.deepStrictEqual(
          eased.exercises.map((exercise) => exercise.targetSets),
          [2, 2],
        );
        assert.strictEqual(removed.status, 204);
        assert.deepStrictEqual(
          left.plannedWorkouts.map((workout) => workout.day),
          ["2027-01-04"],
        );
      }),
    );

    it.effect("refuses a planned workout with nothing to do and one that is not there", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const empty = yield* send(
          api(alice, "POST", "/planned-workouts", { day: "2027-01-04", title: "Pusto" }),
        );

        const missing = yield* send(api(alice, "DELETE", `/planned-workouts/${missingId}`));

        assert.strictEqual(empty.status, 400);
        assert.strictEqual(missing.status, 404);
        assert.strictEqual((yield* read(ErrorTag, missing))._tag, "PlannedWorkoutNotFoundError");
      }),
    );

    it.effect("reads, corrects and removes a Strength Session", () =>
      Effect.gen(function* () {
        const send = yield* serve;
        const squat = yield* squatId;

        const body = {
          day: "2026-10-05",
          perceivedExertion: 7,
          exercises: [{ exerciseId: squat, sets: [{ load: 90, reps: 5 }] }],
        };

        const logged = yield* read(
          StrengthSession,
          yield* send(api(alice, "POST", "/strength-sessions", body)),
        );

        const path = `/strength-sessions/${logged.id}`;

        const updated = yield* read(
          StrengthSession,
          yield* send(api(alice, "PUT", path, { ...body, day: "2026-10-06" })),
        );

        const hidden = yield* send(api(bob, "GET", path));
        const found = yield* read(StrengthSession, yield* send(api(alice, "GET", path)));
        const removed = yield* send(api(alice, "DELETE", path));
        const gone = yield* send(api(alice, "GET", path));

        assert.strictEqual(updated.day, "2026-10-06");
        assert.strictEqual(found.perceivedExertion, 7);
        assert.strictEqual(hidden.status, 404);
        assert.strictEqual(removed.status, 204);
        assert.strictEqual(gone.status, 404);
      }),
    );

    it.effect("counts a Workout Draft in the training load only once it is confirmed", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const send = yield* serve;
        const squat = yield* squatId;

        yield* sql`
          insert into "strengthSessions" ("userId", "day", "loggedAt", "status", "source")
          values (${bob.id}, '2026-09-08', now(), 'draft', 'garmin')
        `;

        const { drafts } = yield* read(DraftList, yield* send(api(bob, "GET", "/workout-drafts")));
        const draft = yield* Effect.fromOption(Option.fromUndefinedOr(drafts[0]));

        const loadOfWeek = send(api(bob, "GET", "/load?day=2026-09-08")).pipe(
          Effect.flatMap((response) => read(TrainingLoad, response)),
        );

        const before = yield* loadOfWeek;

        const path = `/workout-drafts/${draft.id}/confirm`;

        const body = {
          exercises: [{ exerciseId: squat, sets: [{ load: 100, reps: 5 }] }],
          perceivedExertion: 8,
        };

        const confirmed = yield* read(
          WorkoutConfirmation,
          yield* send(api(bob, "POST", path, body)),
        );

        const again = yield* send(api(bob, "POST", path, body));
        const after = yield* loadOfWeek;

        assert.deepStrictEqual(before.recentSessions, []);
        assert.strictEqual(confirmed.strengthSession.status, "confirmed");
        assert.strictEqual(confirmed.progress[0]?.e1rm, 116.7);
        assert.strictEqual(again.status, 404);
        assert.deepStrictEqual(
          after.recentSessions.map((session) => session.id),
          [draft.id],
        );
      }),
    );

    it.effect("dismisses a Workout Draft for good", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const send = yield* serve;

        const [draft] = yield* sql<{ readonly id: string }>`
          insert into "strengthSessions" ("userId", "day", "loggedAt", "status", "source")
          values (${alice.id}, '2026-08-11', now(), 'draft', 'garmin')
          returning "id"
        `;

        const path = `/strength-sessions/${draft?.id}`;
        const dismissed = yield* send(api(alice, "DELETE", path));
        const again = yield* send(api(alice, "DELETE", path));

        const { drafts } = yield* read(
          DraftList,
          yield* send(api(alice, "GET", "/workout-drafts")),
        );

        assert.strictEqual(dismissed.status, 204);
        assert.strictEqual(again.status, 404);
        assert.isFalse(drafts.some(({ id }) => id === draft?.id));
      }),
    );

    it.effect("keeps sync settings and answers 503 while Garmin sync is not configured", () =>
      Effect.gen(function* () {
        const send = yield* serve;

        const defaults = yield* read(
          TrainingSyncSettings,
          yield* send(api(alice, "GET", "/sync-settings")),
        );

        const saved = yield* read(
          TrainingSyncSettings,
          yield* send(
            api(alice, "PUT", "/sync-settings", { autoPushEnabled: false, horizonDays: 7 }),
          ),
        );

        const push = yield* send(api(alice, "POST", "/sync/push", { day: "2026-12-07" }));

        assert.deepInclude(defaults, { autoPushEnabled: true, horizonDays: 14, updatedAt: null });
        assert.deepInclude(saved, { autoPushEnabled: false, horizonDays: 7 });
        assert.strictEqual(push.status, 503);
        assert.strictEqual((yield* read(ErrorTag, push))._tag, "WorkoutSyncUnavailableError");
      }),
    );
  });
});
