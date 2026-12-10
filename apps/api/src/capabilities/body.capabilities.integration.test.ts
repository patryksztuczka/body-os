import { Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { WorkoutSyncProvider } from "@body-os/core/training";
import { insertUser, PgTestLayer } from "@body-os/database/testing";
import { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import { AssessedLabPanel } from "@body-os/domain/body/lab-panel";
import { User } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";

import { AppLayer } from "../app.layer.ts";
import { TelemetryProviderUnused } from "../testing/app.ts";
import { mcpRequest, read, send, ToolResult } from "../testing/mcp-client.ts";
import type { Json } from "../testing/mcp-client.ts";

const ORIGIN = "http://localhost:23500";

const RESOURCE = `${ORIGIN}/api/mcp`;

const SESSION_COOKIE = "session=body-owner";

const ACCESS_TOKEN = "body-owner-token";

const SIGNED_IN_AT = DateTime.toDateUtc(DateTime.makeUnsafe("2026-12-01T12:00:00.000Z"));

const SESSION_EXPIRES_AT = DateTime.toDateUtc(DateTime.makeUnsafe("2027-01-01T00:00:00.000Z"));

const serveFor = (user: User) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const auth = Layer.mock(Auth)({
      sessionOf: (headers) =>
        Effect.succeed(
          headers["cookie"] === SESSION_COOKIE
            ? {
                session: {
                  id: "session-body-owner",
                  token: "token",
                  userId: user.id,
                  expiresAt: SESSION_EXPIRES_AT,
                  createdAt: SIGNED_IN_AT,
                  updatedAt: SIGNED_IN_AT,
                },
                user: {
                  id: user.id,
                  name: user.name,
                  email: user.email,
                  emailVerified: true,
                  createdAt: SIGNED_IN_AT,
                  updatedAt: SIGNED_IN_AT,
                },
              }
            : null,
        ),
      mcpResourceServer: Option.some({
        resource: RESOURCE,
        accessTokenUserOf: () => Effect.succeed(user),
      }),
    });

    const { handler, dispose } = HttpRouter.toWebHandler(
      AppLayer.pipe(
        Layer.provide(WorkoutSyncProvider.layerNotConfigured),
        Layer.provide(TelemetryProviderUnused),
        Layer.provide(Layer.succeed(SqlClient.SqlClient, sql)),
        Layer.provide(SocialSignIn.layer({ github: Option.none(), google: Option.none() })),
        Layer.provide(auth),
        Layer.provide(layerSubprocess().pipe(Layer.provide(NodeServices.layer))),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    return handler;
  });

const userNamed = (id: string) =>
  Effect.map(
    insertUser(id),
    (userId) => new User({ id: userId, name: id, email: `${id}@example.com` }),
  );

const http = (method: "GET" | "POST" | "PUT", path: string, body?: Json) =>
  new Request(`${ORIGIN}${path}`, {
    method,
    headers: { cookie: SESSION_COOKIE, "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const callTool = (name: string, args: { readonly [key: string]: Json }) =>
  mcpRequest(RESOURCE, "tools/call", { name, arguments: args }, `Bearer ${ACCESS_TOKEN}`);

const readJson = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.gen(function* () {
    assert.strictEqual(response.status, 200);

    return yield* read(schema, response);
  });

const weighIns: Json = [
  { takenAt: "2026-11-01T06:00:00.000Z", weightKg: 84, source: "apple-health" },
  {
    takenAt: "2026-11-25T06:00:00.000Z",
    weightKg: 82.6,
    source: "apple-health",
    biaReading: { bodyFatPercent: 19.5, muscleMassKg: 63.2, waterPercent: 55.1 },
  },
  { takenAt: "2026-11-30T06:00:00.000Z", weightKg: 82.2, source: "manual" },
];

const circumferences: Json = [
  { day: "2026-11-30", site: "waist", centimetres: 90 },
  { day: "2026-11-30", site: "neck", centimetres: 40 },
];

const labPanel = {
  day: "2026-11-20",
  lab: "Diagnostyka",
  results: [
    { biomarker: "glucose", value: 95, unit: "mg/dL", labRange: { min: 70, max: 99 } },
    { biomarker: "insulin", value: 8.1, unit: "µIU/mL", labRange: { min: 2.6, max: 24.9 } },
    { biomarker: "hs-crp", value: 0.6, unit: "mg/L", labRange: { max: 5 } },
  ],
} satisfies { readonly [key: string]: Json };

const LoggedMeasurements = Schema.Struct({
  weighIns: Schema.Array(Schema.Struct({ weightKg: Schema.Finite })),
  circumferences: Schema.Array(Schema.Struct({ site: Schema.String })),
});

const resultNamed = (panel: AssessedLabPanel, biomarker: string) =>
  panel.results.find((result) => result.biomarker === biomarker);

describe("Body capabilities", () => {
  layer(PgTestLayer)((it) => {
    it.effect("log and read body measurements and blood tests over HttpApi", () =>
      Effect.gen(function* () {
        const handler = yield* serveFor(yield* userNamed("http-body-owner"));

        const profile = yield* readJson(
          BodyProfile,
          yield* send(handler, http("PUT", "/api/body/profile", { heightCm: 180, sex: "male" })),
        );

        const logged = yield* readJson(
          LoggedMeasurements,
          yield* send(
            handler,
            http("POST", "/api/body/measurements", { weighIns, circumferences }),
          ),
        );

        yield* send(handler, http("POST", "/api/body/measurements", { weighIns }));

        const panel = yield* readJson(
          AssessedLabPanel,
          yield* send(handler, http("POST", "/api/body/lab-panels", labPanel)),
        );

        const body = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(profile, new BodyProfile({ heightCm: 180, sex: "male" }));
        assert.strictEqual(logged.weighIns.length, 3);
        assert.strictEqual(logged.circumferences.length, 2);

        assert.deepStrictEqual(
          resultNamed(panel, "glucose")?.labRangePosition,
          Option.some("within"),
        );
        assert.deepStrictEqual(
          resultNamed(panel, "glucose")?.optimalRangePosition,
          Option.some("above"),
        );
        assert.isTrue(resultNamed(panel, "homa-ir")?.computed);
        assert.closeTo(resultNamed(panel, "homa-ir")?.value ?? 0, (95 * 8.1) / 405, 1e-9);
        assert.isTrue(Option.isNone(resultNamed(panel, "hs-crp")?.optimalRange ?? Option.none()));

        assert.deepStrictEqual(
          body.weight.weightTrend.map((point) => point.weighIn.weightKg),
          [82.6, 82.2],
        );
        assert.isTrue(
          Option.isSome(body.weight.weightTrend[0]?.weighIn.biaReading ?? Option.none()),
        );
        assert.isTrue(Option.isSome(body.weight.weeklyChangeKg));
        assert.deepStrictEqual(body.circumferences.whtr, Option.some(0.5));
        assert.closeTo(Option.getOrThrow(body.circumferences.usNavyEstimatePercent), 18.37, 0.01);
        assert.deepStrictEqual(
          body.labPanels.map((each) => each.id),
          [panel.id],
        );
      }),
    );

    it.effect("log and read body measurements and blood tests over MCP", () =>
      Effect.gen(function* () {
        const handler = yield* serveFor(yield* userNamed("mcp-body-owner"));

        const logged = yield* read(
          ToolResult(LoggedMeasurements),
          yield* send(handler, callTool("logBodyMeasurement", { weighIns, circumferences })),
        );

        const panel = yield* read(
          ToolResult(AssessedLabPanel),
          yield* send(handler, callTool("logLabResults", labPanel)),
        );

        const body = yield* read(
          ToolResult(BodyAndLabs),
          yield* send(handler, callTool("getBodyAndLabs", { since: "2026-11-15" })),
        );

        assert.isFalse(logged.result.isError ?? false);
        assert.strictEqual(logged.result.structuredContent.weighIns.length, 3);
        assert.isTrue(resultNamed(panel.result.structuredContent, "homa-ir")?.computed);
        assert.isTrue(Option.isNone(body.result.structuredContent.bodyProfile));
        assert.isTrue(Option.isNone(body.result.structuredContent.circumferences.whtr));
        assert.deepStrictEqual(
          body.result.structuredContent.weight.weightTrend.map((point) => point.weighIn.weightKg),
          [82.6, 82.2],
        );
        assert.deepStrictEqual(
          body.result.structuredContent.labPanels.map((each) => each.id),
          [panel.result.structuredContent.id],
        );
      }),
    );
  });
});
