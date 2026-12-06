import { McpAuthenticationLayer } from "@body-os/auth";
import { toToolkitHandlers } from "@body-os/capability";
import { toCodeMode, toCodeModeHandlers } from "@body-os/capability/code-mode";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { IdentityToolkit } from "@body-os/domain/identity/identity.contracts";
import { TrainingToolkit } from "@body-os/domain/training/training.contracts";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { IdentityCapabilities } from "../capabilities/identity.capabilities.ts";
import { TrainingCapabilities } from "../capabilities/training.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "body-os",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const CodeMode = toCodeMode([...IdentityCapabilities, ...TrainingCapabilities]);

export const McpLayer = Layer.mergeAll(
  McpServer.toolkit(IdentityToolkit).pipe(
    Layer.provide(toToolkitHandlers(IdentityToolkit, IdentityCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(TrainingToolkit).pipe(
    Layer.provide(toToolkitHandlers(TrainingToolkit, TrainingCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(CodeMode.toolkit).pipe(
    Layer.provide(toCodeModeHandlers(CodeMode, [CurrentUser])),
  ),
).pipe(Layer.provide(McpTransportLayer));
