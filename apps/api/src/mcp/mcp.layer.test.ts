import { AccessTokenUserNotFoundError, Auth } from "@body-os/auth";
import { layerSubprocess } from "@body-os/capability/code-mode";
import { BodyService } from "@body-os/core/body";
import { User, UserId } from "@body-os/domain/identity/user";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option, Schema } from "effect";
import { HttpRouter } from "effect/http";

import { mcpRequest, read, send, ToolResult } from "../testing/mcp-client.ts";
import type { Json } from "../testing/mcp-client.ts";
import { McpLayer } from "./mcp.layer.ts";

const ORIGIN = "http://localhost:23500";

const RESOURCE = `${ORIGIN}/api/mcp`;

const alice = new User({
  id: UserId.make("user-alice"),
  name: "Alice",
  email: "alice@example.com",
});

const AuthWithAccessTokens = Layer.mock(Auth)({
  mcpResourceServer: Option.some({
    resource: RESOURCE,
    accessTokenUserOf: (token: string) =>
      token === "alice-token"
        ? Effect.succeed(alice)
        : Effect.fail(new AccessTokenUserNotFoundError({ userId: UserId.make("user-gone") })),
  }),
});

const AuthWithoutBaseUrl = Layer.mock(Auth)({ mcpResourceServer: Option.none() });

const serve = (auth: Layer.Layer<Auth>) =>
  Effect.gen(function* () {
    const { handler, dispose } = HttpRouter.toWebHandler(
      McpLayer.pipe(
        Layer.provide(Layer.mock(BodyService)({})),
        Layer.provide(auth),
        Layer.provide(layerSubprocess().pipe(Layer.provide(NodeServices.layer))),
      ),
      { disableLogger: true },
    );

    yield* Effect.addFinalizer(() => Effect.promise(dispose));

    return handler;
  });

const listTools = (authorization?: string) => mcpRequest(RESOURCE, "tools/list", {}, authorization);

const callTool = (name: string, args: { readonly [key: string]: Json }) =>
  mcpRequest(RESOURCE, "tools/call", { name, arguments: args }, "Bearer alice-token");

const JsonRpcError = Schema.Struct({
  error: Schema.Struct({ code: Schema.Finite, message: Schema.String }),
  id: Schema.Null,
});

const ToolList = Schema.Struct({
  result: Schema.Struct({ tools: Schema.Array(Schema.Struct({ name: Schema.String })) }),
});

const ToolError = Schema.Struct({
  result: Schema.Struct({
    isError: Schema.Literal(true),
    content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  }),
});

const ProgramResult = Schema.Struct({
  result: Schema.Array(Schema.String),
  toolCalls: Schema.Array(Schema.String),
});

describe("McpLayer with access tokens", () => {
  it.effect("refuses a request without an access token with an RFC 9728 challenge", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools());
      const body = yield* read(JsonRpcError, response);

      assert.strictEqual(response.status, 401);
      assert.strictEqual(
        response.headers.get("www-authenticate"),
        `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp"`,
      );
      assert.strictEqual(body.error.code, -32000);
    }),
  );

  it.effect("refuses an access token whose User is unknown", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools("Bearer stolen-token"));

      assert.strictEqual(response.status, 401);
      assert.include(response.headers.get("www-authenticate") ?? "", "resource_metadata=");
    }),
  );

  it.effect("refuses a scheme other than Bearer", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const response = yield* send(handler, listTools("DPoP alice-token"));

      assert.strictEqual(response.status, 401);
    }),
  );

  it.effect("lists the Identity and Body tools and code mode", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolList,
        yield* send(handler, listTools("Bearer alice-token")),
      );

      assert.deepStrictEqual(
        result.tools.map((tool) => tool.name),
        [
          "getCurrentUser",
          "setBodyProfile",
          "logBodyMeasurement",
          "logLabResults",
          "getBodyAndLabs",
          "search",
          "execute",
        ],
      );
    }),
  );

  it.effect("runs a tool for the Current User the access token names", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolResult(User),
        yield* send(handler, callTool("getCurrentUser", {})),
      );

      assert.isFalse(result.isError ?? false);
      assert.strictEqual(result.structuredContent.id, alice.id);
      assert.strictEqual(result.structuredContent.email, alice.email);
    }),
  );

  it.effect("runs a program as the Current User the access token names", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolResult(ProgramResult),
        yield* send(
          handler,
          callTool("execute", {
            code: "const user = await tools.getCurrentUser({}); return [user.name, user.email];",
          }),
        ),
      );

      assert.isFalse(result.isError ?? false);
      assert.deepStrictEqual(result.structuredContent.result, ["Alice", "alice@example.com"]);
      assert.deepStrictEqual(result.structuredContent.toolCalls, ["getCurrentUser"]);
    }),
  );

  it.effect("returns a failing program as a tool error result", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithAccessTokens);

      const { result } = yield* read(
        ToolError,
        yield* send(handler, callTool("execute", { code: 'throw new Error("no such tool");' })),
      );

      assert.include(result.content.map((part) => part.text).join(""), "no such tool");
    }),
  );
});

describe("McpLayer without AUTH_BASE_URL", () => {
  it.effect("answers 503", () =>
    Effect.gen(function* () {
      const handler = yield* serve(AuthWithoutBaseUrl);

      const response = yield* send(handler, listTools("Bearer alice-token"));

      assert.strictEqual(response.status, 503);
    }),
  );
});
