import { ApiOrigin } from "@body-os/client-runtime/api-origin";
import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import {
  ConsentsHttpLayer,
  McpClientDirectoryHttpLayer,
  SignInMethodsHttpClientLayer,
} from "@body-os/client-runtime/identity";
import { RegistryProvider } from "@effect/atom-react";
import { render, screen } from "@testing-library/react";
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { Atom } from "effect/reactivity";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vite-plus/test";

import { McpPage } from "../features/mcp/index.ts";
import { SignedInLayout } from "./signed-in-layout.tsx";

interface Answer {
  readonly status: number;
  readonly body: string;
}

const apiAnswering = (answer: (url: URL) => Answer, answered: Promise<void>) =>
  Layer.mergeAll(ConsentsHttpLayer, McpClientDirectoryHttpLayer, SignInMethodsHttpClientLayer).pipe(
    Layer.provide(ApiOrigin.layer("http://api.test")),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          const { status, body } = answer(url);

          return Effect.promise(() => answered).pipe(
            Effect.as(
              HttpClientResponse.fromWeb(
                request,
                new Response(body, { status, headers: { "content-type": "application/json" } }),
              ),
            ),
          );
        }),
      ),
    ),
  );

const renderMcpAnswering = (
  answer: (url: URL) => Answer,
  answered: Promise<void> = Promise.resolve(),
) => {
  const router = createMemoryRouter(
    [
      { element: <SignedInLayout />, children: [{ path: "mcp", element: <McpPage /> }] },
      { path: "sign-in", element: <p>sign in</p> },
    ],
    { initialEntries: ["/mcp?x=1"] },
  );

  render(
    <RegistryProvider
      initialValues={[Atom.initialValue(clientLayer, apiAnswering(answer, answered))]}
    >
      <RouterProvider router={router} />
    </RegistryProvider>,
  );

  return router;
};

describe("session expiry", () => {
  it("sends the user to sign in when the API says the session is gone", async () => {
    const api = Promise.withResolvers<void>();
    const router = renderMcpAnswering(() => ({ status: 401, body: "{}" }), api.promise);

    expect(await screen.findByText("Asystenci AI")).toBeInTheDocument();

    api.resolve();

    expect(await screen.findByText("sign in")).toBeInTheDocument();
    expect(router.state.location.search).toBe("?redirectTo=%2Fmcp%3Fx%3D1&expired=1");
  });

  it("leaves other failures to the page", async () => {
    const router = renderMcpAnswering(() => ({ status: 503, body: "{}" }));

    expect(await screen.findByText(/Nie udało się wczytać asystentów/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/mcp");
  });

  it("shows the MCP clients the User allowed", async () => {
    renderMcpAnswering((url) =>
      url.pathname.endsWith("/get-consents")
        ? {
            status: 200,
            body: JSON.stringify([
              {
                id: "consent-1",
                clientId: "client-1",
                scopes: ["openid"],
                createdAt: "2026-12-01T09:00:00.000Z",
              },
            ]),
          }
        : { status: 200, body: JSON.stringify({ client_id: "client-1", client_name: "Claude" }) },
    );

    expect(await screen.findByText("Claude")).toBeInTheDocument();
  });
});
