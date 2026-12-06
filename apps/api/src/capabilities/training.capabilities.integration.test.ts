import { AccessTokenUserNotFoundError, Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { PgTestLayer } from "@body-os/database/testing";
import { User, UserId } from "@body-os/domain/identity/user";
import { Exercise } from "@body-os/domain/training/exercise";
import { StrengthSession } from "@body-os/domain/training/strength-session";
import { Template } from "@body-os/domain/training/template";
import { PreviousPerformance, TrainingLoad } from "@body-os/domain/training/training-load";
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
  });
});
