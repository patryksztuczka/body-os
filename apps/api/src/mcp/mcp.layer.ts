import { McpAuthenticationLayer } from "@body-os/auth";
import { toToolkitHandlers } from "@body-os/capability";
import { toCodeMode, toCodeModeHandlers } from "@body-os/capability/code-mode";
import { BodyToolkit } from "@body-os/domain/body/body.contracts";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { IdentityToolkit } from "@body-os/domain/identity/identity.contracts";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { BodyCapabilities } from "../capabilities/body.capabilities.ts";
import { IdentityCapabilities } from "../capabilities/identity.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "body-os",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const CodeMode = toCodeMode([...IdentityCapabilities, ...BodyCapabilities]);

export const McpLayer = Layer.mergeAll(
  McpServer.toolkit(IdentityToolkit).pipe(
    Layer.provide(toToolkitHandlers(IdentityToolkit, IdentityCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(BodyToolkit).pipe(
    Layer.provide(toToolkitHandlers(BodyToolkit, BodyCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(CodeMode.toolkit).pipe(
    Layer.provide(toCodeModeHandlers(CodeMode, [CurrentUser])),
  ),
).pipe(Layer.provide(McpTransportLayer));
