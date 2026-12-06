import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import {
  Consent,
  Consents,
  ConsentsUnavailableError,
  McpClientDirectory,
  McpClientProfile,
  SignInMethodsClient,
} from "@body-os/client-runtime/identity";
import type { ConsentsApi } from "@body-os/client-runtime/identity";
import { ConsentId } from "@body-os/domain/identity/consent";
import { McpClientId } from "@body-os/domain/identity/mcp-client";
import { RegistryProvider } from "@effect/atom-react";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { DateTime, Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { McpPage } from "./mcp-page.tsx";

const claudeConsent = new Consent({
  id: ConsentId.make("consent-1"),
  clientId: McpClientId.make("client-1"),
  scopes: ["openid", "offline_access"],
  createdAt: DateTime.makeUnsafe("2026-12-01T09:00:00.000Z"),
});

const renderMcpPage = (list: ConsentsApi["list"]) =>
  render(
    <RegistryProvider
      initialValues={[
        Atom.initialValue(
          clientLayer,
          Layer.mergeAll(
            Layer.succeed(Consents, Consents.of({ list })),
            Layer.succeed(
              McpClientDirectory,
              McpClientDirectory.of({
                profileOf: (clientId) =>
                  Effect.succeed(new McpClientProfile({ clientId, name: Option.some("Claude") })),
              }),
            ),
            Layer.mock(SignInMethodsClient, {}),
          ),
        ),
      ]}
    >
      <McpPage />
    </RegistryProvider>,
  );

describe("McpPage", () => {
  it("shows the MCP server address on this origin and copies it", async () => {
    const user = userEvent.setup();

    renderMcpPage(Effect.succeed([]));

    const address = `${globalThis.location.origin}/api/mcp`;

    expect(screen.getByLabelText("MCP server address")).toHaveValue(address);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(await globalThis.navigator.clipboard.readText()).toBe(address);
  });

  it("lists each MCP client the User allowed, by its public name", async () => {
    renderMcpPage(Effect.succeed([claudeConsent]));

    expect(await screen.findByText("Claude")).toBeInTheDocument();
    expect(screen.getByText(/^Allowed on /)).toBeInTheDocument();
  });

  it("says so when no MCP client is allowed yet", async () => {
    renderMcpPage(Effect.succeed([]));

    expect(await screen.findByText("You have not allowed any assistant yet.")).toBeInTheDocument();
  });

  it("shows why the list could not load and offers to try again", async () => {
    renderMcpPage(Effect.fail(new ConsentsUnavailableError({ reason: "api down" })));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load your assistants: api down",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
