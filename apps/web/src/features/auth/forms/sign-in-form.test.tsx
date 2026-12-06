import {
  McpClientDirectoryUnavailableError,
  McpClientProfile,
} from "@body-os/client-runtime/identity";
import { McpClientId } from "@body-os/domain/identity/mcp-client";
import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Effect, Option } from "effect";
import { describe, expect, it, vi } from "vite-plus/test";

import type { AuthGateway } from "../api/auth-client.ts";
import { fakeAuthGateway, renderAuthPage } from "../testing/render-auth-page.tsx";
import { SignInPage } from "./sign-in-form.tsx";

const MCP_CLIENT_REQUEST = new URLSearchParams({
  client_id: "client-123",
  redirect_uri: "http://localhost:33418/callback",
  response_type: "code",
  scope: "openid profile",
  prompt: "login",
  exp: "1893456000",
  sig: "signature",
}).toString();

const fillAndSubmit = async () => {
  await userEvent.type(screen.getByLabelText("E-mail"), "ana@example.com");
  await userEvent.type(screen.getByLabelText("Hasło"), "correct-horse");
  await userEvent.click(screen.getByRole("button", { name: "Zaloguj się" }));
};

describe("SignInPage", () => {
  it("returns to the page the user wanted after signing in", async () => {
    const router = renderAuthPage(<SignInPage />, {
      path: "/sign-in?redirectTo=%2Foauth%2Fconsent%3Fx%3D1",
    });

    await fillAndSubmit();

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
      "/oauth/consent?x=1",
    );
  });

  it("goes to the start page after a normal Sign-in even when the server names a URL", async () => {
    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    const gateway = fakeAuthGateway({
      signInEmail: () => Promise.resolve({ ok: true, url: "http://localhost/elsewhere" }),
      followRedirect,
    });

    const router = renderAuthPage(<SignInPage />, { path: "/sign-in", gateway });

    await fillAndSubmit();

    expect(await screen.findByText("elsewhere")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    expect(followRedirect).not.toHaveBeenCalled();
  });

  it("continues the MCP client's authorization after Sign-in", async () => {
    const consent = `/oauth/consent?${MCP_CLIENT_REQUEST}`;
    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    const gateway = fakeAuthGateway({
      signInEmail: () => Promise.resolve({ ok: true, url: consent }),
      followRedirect,
    });

    const router = renderAuthPage(<SignInPage />, {
      path: `/sign-in?${MCP_CLIENT_REQUEST}`,
      gateway,
    });

    await fillAndSubmit();

    expect(followRedirect).toHaveBeenCalledWith(consent);
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("explains an expired request from an MCP client", async () => {
    const gateway = fakeAuthGateway({
      signInEmail: () =>
        Promise.resolve({
          ok: false,
          status: 400,
          code: "invalid_signature",
          message: "Bad Request",
        }),
    });

    renderAuthPage(<SignInPage />, { path: `/sign-in?${MCP_CLIENT_REQUEST}`, gateway });

    await fillAndSubmit();

    expect(
      await screen.findByText(
        "Ta prośba o połączenie wygasła. Zacznij od nowa w aplikacji, która Cię tu przysłała.",
      ),
    ).toBeInTheDocument();
  });

  it("hides social sign-in when the server enables no provider", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in", providers: [] });

    expect(screen.queryByRole("button", { name: /Kontynuuj przez/ })).not.toBeInTheDocument();
  });

  it("follows the provider's page for Social sign-in", async () => {
    const providerPage = "https://github.com/login/oauth/authorize?client_id=x";

    const signInSocial = vi.fn<AuthGateway["signInSocial"]>(() =>
      Promise.resolve({ ok: true, url: providerPage }),
    );

    const followRedirect = vi.fn<AuthGateway["followRedirect"]>();

    renderAuthPage(<SignInPage />, {
      path: "/sign-in?redirectTo=%2Foauth%2Fconsent",
      providers: ["github"],
      gateway: fakeAuthGateway({ signInSocial, followRedirect }),
    });

    await userEvent.click(screen.getByRole("button", { name: "Kontynuuj przez GitHub" }));

    expect(signInSocial).toHaveBeenCalledWith(
      "github",
      `${globalThis.location.origin}/oauth/consent`,
    );
    expect(followRedirect).toHaveBeenCalledWith(providerPage);
  });

  it("offers each provider the server enables", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in", providers: ["github"] });

    expect(screen.getByRole("button", { name: "Kontynuuj przez GitHub" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Kontynuuj przez Google" }),
    ).not.toBeInTheDocument();
  });

  it("names the MCP client that asks for access", async () => {
    renderAuthPage(<SignInPage />, {
      path: `/sign-in?${MCP_CLIENT_REQUEST}`,
      mcpClientsBeforeSignIn: (signedQuery) => {
        expect(new URLSearchParams(signedQuery).get("sig")).not.toBeNull();

        return Effect.succeed(
          new McpClientProfile({
            clientId: McpClientId.make("client-1"),
            name: Option.some("Claude"),
          }),
        );
      },
    });

    expect(await screen.findByText("Claude prosi o dostęp")).toBeInTheDocument();
  });

  it("speaks of an AI assistant when the MCP client's name cannot be read yet", async () => {
    renderAuthPage(<SignInPage />, {
      path: `/sign-in?${MCP_CLIENT_REQUEST}`,
      mcpClientsBeforeSignIn: () =>
        Effect.fail(new McpClientDirectoryUnavailableError({ reason: "invalid_signature" })),
    });

    expect(await screen.findByText("Asystent AI prosi o dostęp")).toBeInTheDocument();
  });

  it("shows no MCP client when nobody asked for access", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    expect(screen.getByRole("heading", { name: "Witaj z powrotem" })).toBeInTheDocument();
    expect(screen.queryByText(/prosi o dostęp/)).not.toBeInTheDocument();
  });

  it("offers no way to create an account or reset a password", () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    expect(screen.queryAllByRole("link")).toEqual([]);
  });

  it("shows the password on request", async () => {
    renderAuthPage(<SignInPage />, { path: "/sign-in" });

    await userEvent.type(screen.getByLabelText("Hasło"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));

    expect(screen.getByLabelText("Hasło")).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Pokaż hasło" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
