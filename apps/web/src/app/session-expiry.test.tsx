import { ApiOrigin } from "@body-os/client-runtime/api-origin";
import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import {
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

import { ConsentPage } from "../features/auth/index.ts";
import { SignedInLayout } from "./signed-in-layout.tsx";

interface Answer {
  readonly status: number;
  readonly body: string;
}

const CONSENT_PATH = `/oauth/consent?${new URLSearchParams({
  client_id: "client-1",
  scope: "openid",
  exp: "1893456000",
  sig: "signature",
}).toString()}`;

const apiAnswering = (answer: Answer, answered: Promise<void>) =>
  Layer.mergeAll(McpClientDirectoryHttpLayer, SignInMethodsHttpClientLayer).pipe(
    Layer.provide(ApiOrigin.layer("http://api.test")),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.promise(() => answered).pipe(
            Effect.as(
              HttpClientResponse.fromWeb(
                request,
                new Response(answer.body, {
                  status: answer.status,
                  headers: { "content-type": "application/json" },
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );

const renderConsentAnswering = (answer: Answer, answered: Promise<void> = Promise.resolve()) => {
  const router = createMemoryRouter(
    [
      {
        element: <SignedInLayout />,
        children: [{ path: "oauth/consent", element: <ConsentPage /> }],
      },
      { path: "sign-in", element: <p>sign in</p> },
    ],
    { initialEntries: [CONSENT_PATH] },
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
    const router = renderConsentAnswering({ status: 401, body: "{}" }, api.promise);

    expect(await screen.findByText(/Twoje dane zostają w Twojej bazie/)).toBeInTheDocument();

    api.resolve();

    expect(await screen.findByText("sign in")).toBeInTheDocument();
    expect(router.state.location.search).toBe(
      `?${new URLSearchParams({ redirectTo: CONSENT_PATH, expired: "1" }).toString()}`,
    );
  });

  it("leaves other failures to the page", async () => {
    const router = renderConsentAnswering({ status: 503, body: "{}" });

    expect(
      await screen.findByRole("heading", { name: "Nie udało się wczytać tej prośby" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/oauth/consent");
  });

  it("names the MCP client while the session holds", async () => {
    renderConsentAnswering({
      status: 200,
      body: JSON.stringify({ client_id: "client-1", client_name: "Claude" }),
    });

    expect(await screen.findByRole("heading", { name: "Połącz Claude" })).toBeInTheDocument();
  });
});
