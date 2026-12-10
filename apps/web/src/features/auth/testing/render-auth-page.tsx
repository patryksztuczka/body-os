import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient } from "@body-os/client-runtime/body";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import {
  McpClientDirectory,
  McpClientProfile,
  SignInMethodsClient,
} from "@body-os/client-runtime/identity";
import type { McpClientDirectoryApi } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import { TelemetryClient } from "@body-os/client-runtime/telemetry";
import { TrainingClient } from "@body-os/client-runtime/training";
import { McpClientId } from "@body-os/domain/identity/mcp-client";
import { SignInMethods } from "@body-os/domain/identity/sign-in-methods";
import type { SocialProvider } from "@body-os/domain/identity/sign-in-methods";
import { RegistryProvider } from "@effect/atom-react";
import { render } from "@testing-library/react";
import { Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";

import type { AuthGateway, RedirectOutcome } from "../api/auth-client.ts";
import { AuthGatewayProvider } from "../api/auth-gateway-context.tsx";

const stay = (): Promise<RedirectOutcome> => Promise.resolve({ ok: true, url: undefined });

export const fakeAuthGateway = (overrides: Partial<AuthGateway> = {}): AuthGateway => ({
  isSignedIn: () => Promise.resolve(false),
  signInEmail: stay,
  signInSocial: stay,
  answerConsent: stay,
  followRedirect: () => undefined,
  ...overrides,
});

export const unnamedMcpClient: McpClientDirectoryApi["profileOf"] = (clientId) =>
  Effect.succeed(new McpClientProfile({ clientId, name: Option.none() }));

const unnamedMcpClientBeforeSignIn: McpClientDirectoryApi["profileBeforeSignIn"] = (signedQuery) =>
  Effect.succeed(
    new McpClientProfile({
      clientId: McpClientId.make(new URLSearchParams(signedQuery).get("client_id") ?? ""),
      name: Option.none(),
    }),
  );

const clientsFor = (providers: ReadonlyArray<SocialProvider>, directory: McpClientDirectoryApi) =>
  Layer.mergeAll(
    Layer.succeed(McpClientDirectory, McpClientDirectory.of(directory)),
    Layer.succeed(
      SignInMethodsClient,
      SignInMethodsClient.of({
        list: Effect.succeed(new SignInMethods({ socialProviders: [...providers] })),
      }),
    ),
    Layer.mock(BodyClient, {}),
    Layer.mock(CheckIns, {}),
    Layer.mock(Drinks, {}),
    Layer.mock(DiagnosticsClient, {}),
    Layer.mock(TelemetryClient, {}),
    Layer.mock(TrainingClient, {}),
    Layer.mock(NutritionClient, {}),
  );

export const renderAuthPage = (
  page: ReactElement,
  options: {
    readonly path: string;
    readonly gateway?: AuthGateway;
    readonly providers?: ReadonlyArray<SocialProvider>;
    readonly mcpClients?: McpClientDirectoryApi["profileOf"];
    readonly mcpClientsBeforeSignIn?: McpClientDirectoryApi["profileBeforeSignIn"];
  },
) => {
  const router = createMemoryRouter(
    [
      { path: new URL(options.path, "http://test.invalid").pathname, element: page },
      { path: "*", element: <p>elsewhere</p> },
    ],
    { initialEntries: [options.path] },
  );

  render(
    <RegistryProvider
      initialValues={[
        Atom.initialValue(
          clientLayer,
          clientsFor(options.providers ?? [], {
            profileOf: options.mcpClients ?? unnamedMcpClient,
            profileBeforeSignIn: options.mcpClientsBeforeSignIn ?? unnamedMcpClientBeforeSignIn,
          }),
        ),
      ]}
    >
      <AuthGatewayProvider gateway={options.gateway ?? fakeAuthGateway()}>
        <RouterProvider router={router} />
      </AuthGatewayProvider>
    </RegistryProvider>,
  );

  return router;
};
