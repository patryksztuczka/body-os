import { Auth, SocialSignIn } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { WorkoutSyncProvider } from "@body-os/core/training";
import { insertUser, PgTestLayer } from "@body-os/database/testing";
import { BodyAndLabs } from "@body-os/domain/body/body-and-labs";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { AssessedLabPanel } from "@body-os/domain/body/lab-panel";
import { WeighIn } from "@body-os/domain/body/weigh-in";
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

const http = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: Json) =>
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

    it.effect("let Apple Health own a weighing over HttpApi", () =>
      Effect.gen(function* () {
        const handler = yield* serveFor(yield* userNamed("http-apple-health-owner"));
        const fromScale = { takenAt: "2026-11-25T06:22:41.318Z", source: "apple-health" };

        yield* readJson(
          LoggedMeasurements,
          yield* send(
            handler,
            http("POST", "/api/body/measurements", {
              weighIns: [{ takenAt: "2026-11-24T05:00:00.000Z", weightKg: 86.9, source: "manual" }],
            }),
          ),
        );

        yield* readJson(
          LoggedMeasurements,
          yield* send(
            handler,
            http("POST", "/api/body/measurements", {
              weighIns: [
                { takenAt: "2026-11-24T06:10:05.120Z", weightKg: 86.7, source: "apple-health" },
                { ...fromScale, weightKg: 86.4 },
              ],
            }),
          ),
        );

        const refused = yield* send(
          handler,
          http("POST", "/api/body/measurements", {
            weighIns: [{ takenAt: "2026-11-25T08:00:00.000Z", weightKg: 86, source: "manual" }],
          }),
        );

        const refusal = yield* read(
          Schema.Struct({ _tag: Schema.String, appleHealthWeighIn: WeighIn }),
          refused,
        );

        assert.strictEqual(refused.status, 409);
        assert.strictEqual(refusal._tag, "WeighInCoveredByAppleHealthError");
        assert.strictEqual(refusal.appleHealthWeighIn.weightKg, 86.4);

        const corrected = yield* readJson(
          WeighIn,
          yield* send(
            handler,
            http("PUT", "/api/body/weigh-ins", {
              originalTakenAt: fromScale.takenAt,
              weighIn: { ...fromScale, weightKg: 85.9 },
            }),
          ),
        );

        const moved = yield* send(
          handler,
          http("PUT", "/api/body/weigh-ins", {
            originalTakenAt: fromScale.takenAt,
            weighIn: { ...fromScale, takenAt: "2026-11-25T07:00:00.000Z", weightKg: 85.9 },
          }),
        );

        yield* send(
          handler,
          http("POST", "/api/body/measurements", { weighIns: [{ ...fromScale, weightKg: 86.4 }] }),
        );

        const body = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.strictEqual(corrected.weightKg, 85.9);
        assert.strictEqual(moved.status, 422);
        assert.deepStrictEqual(
          body.weight.weightTrend.map((point) => [
            DateTime.formatIso(point.weighIn.takenAt),
            point.weighIn.weightKg,
          ]),
          [
            ["2026-11-24T06:10:05.120Z", 86.7],
            ["2026-11-25T06:22:41.318Z", 85.9],
          ],
        );
        assert.deepStrictEqual(
          body.weight.supersededWeighIns.map((each) => [
            DateTime.formatIso(each.weighIn.takenAt),
            DateTime.formatIso(each.supersededBy.takenAt),
          ]),
          [["2026-11-24T05:00:00.000Z", "2026-11-24T06:10:05.120Z"]],
        );
      }),
    );

    it.effect("edit and delete circumferences and weigh-ins over HttpApi", () =>
      Effect.gen(function* () {
        const handler = yield* serveFor(yield* userNamed("http-body-edit-owner"));

        yield* readJson(
          BodyProfile,
          yield* send(handler, http("PUT", "/api/body/profile", { heightCm: 180, sex: "male" })),
        );

        yield* readJson(
          LoggedMeasurements,
          yield* send(
            handler,
            http("POST", "/api/body/measurements", { weighIns, circumferences }),
          ),
        );

        const replacedSameDay = yield* readJson(
          Schema.Array(Circumference),
          yield* send(
            handler,
            http("PUT", "/api/body/circumferences/2026-11-30", {
              circumferences: [{ site: "waist", centimetres: 86 }],
            }),
          ),
        );

        assert.deepStrictEqual(replacedSameDay, [
          new Circumference({ day: Day.make("2026-11-30"), site: "waist", centimetres: 86 }),
        ]);

        const afterSameDayReplace = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.closeTo(Option.getOrThrow(afterSameDayReplace.circumferences.whtr), 86 / 180, 1e-9);
        assert.isTrue(Option.isNone(afterSameDayReplace.circumferences.usNavyEstimatePercent));

        const movedDay = yield* readJson(
          Schema.Array(Circumference),
          yield* send(
            handler,
            http("PUT", "/api/body/circumferences/2026-11-30", {
              targetDay: "2026-11-29",
              circumferences: [
                { site: "waist", centimetres: 85 },
                { site: "neck", centimetres: 39 },
              ],
            }),
          ),
        );

        assert.deepStrictEqual(movedDay, [
          new Circumference({ day: Day.make("2026-11-29"), site: "waist", centimetres: 85 }),
          new Circumference({ day: Day.make("2026-11-29"), site: "neck", centimetres: 39 }),
        ]);

        const afterMove = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(
          afterMove.circumferences.history.map((each) => [each.day, each.site, each.centimetres]),
          [
            ["2026-11-29", "neck", 39],
            ["2026-11-29", "waist", 85],
          ],
        );
        assert.closeTo(Option.getOrThrow(afterMove.circumferences.whtr), 85 / 180, 1e-9);
        assert.isTrue(Option.isSome(afterMove.circumferences.usNavyEstimatePercent));

        const deleteSiteResponse = yield* send(
          handler,
          http("DELETE", "/api/body/circumferences/2026-11-29?site=neck"),
        );

        assert.strictEqual(deleteSiteResponse.status, 204);

        const afterDeleteSite = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(
          afterDeleteSite.circumferences.history.map((each) => [
            each.day,
            each.site,
            each.centimetres,
          ]),
          [["2026-11-29", "waist", 85]],
        );
        assert.isTrue(Option.isNone(afterDeleteSite.circumferences.usNavyEstimatePercent));

        const deleteDayResponse = yield* send(
          handler,
          http("DELETE", "/api/body/circumferences/2026-11-29"),
        );

        assert.strictEqual(deleteDayResponse.status, 204);

        const afterDeleteDay = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(afterDeleteDay.circumferences.history, []);
        assert.isTrue(Option.isNone(afterDeleteDay.circumferences.whtr));

        const updatedWeighIn = yield* readJson(
          WeighIn,
          yield* send(
            handler,
            http("PUT", "/api/body/weigh-ins", {
              originalTakenAt: "2026-11-30T06:00:00.000Z",
              weighIn: {
                takenAt: "2026-11-29T07:00:00.000Z",
                weightKg: 81.0,
                source: "manual",
              },
            }),
          ),
        );

        assert.strictEqual(updatedWeighIn.weightKg, 81.0);
        assert.isTrue(
          DateTime.Equivalence(
            updatedWeighIn.takenAt,
            DateTime.makeUnsafe("2026-11-29T07:00:00.000Z"),
          ),
        );

        const afterWeighInUpdate = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(
          afterWeighInUpdate.weight.weightTrend.map((point) => [
            DateTime.formatIso(point.weighIn.takenAt),
            point.weighIn.weightKg,
          ]),
          [
            ["2026-11-25T06:00:00.000Z", 82.6],
            ["2026-11-29T07:00:00.000Z", 81],
          ],
        );

        const deleteWeighInResponse = yield* send(
          handler,
          http(
            "DELETE",
            `/api/body/weigh-ins?takenAt=${encodeURIComponent("2026-11-29T07:00:00.000Z")}`,
          ),
        );

        assert.strictEqual(deleteWeighInResponse.status, 204);

        const afterWeighInDelete = yield* readJson(
          BodyAndLabs,
          yield* send(handler, http("GET", "/api/body?since=2026-11-15")),
        );

        assert.deepStrictEqual(
          afterWeighInDelete.weight.weightTrend.map((point) => [
            DateTime.formatIso(point.weighIn.takenAt),
            point.weighIn.weightKg,
          ]),
          [["2026-11-25T06:00:00.000Z", 82.6]],
        );
      }),
    );
  });
});
