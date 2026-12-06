import { McpClientId } from "@body-os/domain/identity/mcp-client";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Atom, AtomRegistry } from "effect/reactivity";

import { ApiOrigin } from "../api-origin/index.ts";
import { clientLayer } from "../atom-runtime/index.ts";
import {
  mcpClientProfile,
  McpClientDirectoryHttpLayer,
  SignInMethodsHttpClientLayer,
} from "../identity/index.ts";
import { onSessionExpired, sessionExpiries } from "./session-expiry.ts";

const apiAnswering = (status: number, body: string) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(body, { status, headers: { "content-type": "application/json" } }),
        ),
      ),
    ),
  );

const registryAnswering = (status: number, body: string) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      AtomRegistry.make({
        initialValues: [
          Atom.initialValue(
            clientLayer,
            Layer.mergeAll(McpClientDirectoryHttpLayer, SignInMethodsHttpClientLayer).pipe(
              Layer.provide([ApiOrigin.layer("http://api.test"), apiAnswering(status, body)]),
            ),
          ),
        ],
      }),
    ),
    (registry) => Effect.sync(() => registry.dispose()),
  );

const claude = mcpClientProfile(McpClientId.make("client-1"));

describe("sessionExpiries", () => {
  it.effect("counts a session the api refused, whichever atom made the call", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering(401, '{"_tag":"UnauthorizedError"}');

      registry.mount(sessionExpiries);

      const error = yield* AtomRegistry.getResult(registry, claude).pipe(Effect.flip);

      assert.strictEqual(error._tag, "UnauthorizedError");
      assert.strictEqual(registry.get(sessionExpiries), 1);
    }),
  );

  it.effect("tells a watcher once per refused session", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering(401, '{"_tag":"UnauthorizedError"}');
      const heard: Array<true> = [];

      yield* Effect.acquireRelease(
        Effect.sync(() => onSessionExpired(registry, () => heard.push(true))),
        (unsubscribe) => Effect.sync(unsubscribe),
      );

      yield* AtomRegistry.getResult(registry, claude).pipe(Effect.flip);

      assert.deepStrictEqual(heard, [true]);
    }),
  );

  it.effect("stays put when the api answers", () =>
    Effect.gen(function* () {
      const registry = yield* registryAnswering(
        200,
        JSON.stringify({ client_id: "client-1", client_name: "Claude" }),
      );

      yield* AtomRegistry.getResult(registry, claude);

      assert.strictEqual(registry.get(sessionExpiries), 0);
    }),
  );
});
