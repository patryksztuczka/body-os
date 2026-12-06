import { McpAuthenticationLayer } from "@body-os/auth";
import { toToolkitHandlers } from "@body-os/capability";
import { toCodeMode, toCodeModeHandlers } from "@body-os/capability/code-mode";
import { BodyToolkit } from "@body-os/domain/body/body.contracts";
import { ContextToolkit } from "@body-os/domain/context/context.contracts";
import { DiagnosticsToolkit } from "@body-os/domain/diagnostics/diagnostics.contracts";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { IdentityToolkit } from "@body-os/domain/identity/identity.contracts";
import { NutritionToolkit } from "@body-os/domain/nutrition/nutrition.contracts";
import { TelemetryToolkit } from "@body-os/domain/telemetry/telemetry.contracts";
import { TrainingToolkit } from "@body-os/domain/training/training.contracts";
import { Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";

import { BodyCapabilities } from "../capabilities/body.capabilities.ts";
import { ContextCapabilities } from "../capabilities/context.capabilities.ts";
import { DiagnosticsCapabilities } from "../capabilities/diagnostics.capabilities.ts";
import { IdentityCapabilities } from "../capabilities/identity.capabilities.ts";
import { NutritionCapabilities } from "../capabilities/nutrition.capabilities.ts";
import { TelemetryCapabilities } from "../capabilities/telemetry.capabilities.ts";
import { TrainingCapabilities } from "../capabilities/training.capabilities.ts";

const McpTransportLayer = McpServer.layerHttpRequestScoped({
  name: "body-os",
  version: "1.0.0",
  path: "/api/mcp",
  protocols: [McpProtocol.v2026_07_28],
}).pipe(Layer.orDie, Layer.provide(McpAuthenticationLayer));

const CodeMode = toCodeMode([
  ...IdentityCapabilities,
  ...BodyCapabilities,
  ...ContextCapabilities,
  ...TelemetryCapabilities,
  ...TrainingCapabilities,
  ...NutritionCapabilities,
  ...DiagnosticsCapabilities,
]);

export const McpLayer = Layer.mergeAll(
  McpServer.toolkit(IdentityToolkit).pipe(
    Layer.provide(toToolkitHandlers(IdentityToolkit, IdentityCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(BodyToolkit).pipe(
    Layer.provide(toToolkitHandlers(BodyToolkit, BodyCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(ContextToolkit).pipe(
    Layer.provide(toToolkitHandlers(ContextToolkit, ContextCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(TelemetryToolkit).pipe(
    Layer.provide(toToolkitHandlers(TelemetryToolkit, TelemetryCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(TrainingToolkit).pipe(
    Layer.provide(toToolkitHandlers(TrainingToolkit, TrainingCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(NutritionToolkit).pipe(
    Layer.provide(toToolkitHandlers(NutritionToolkit, NutritionCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(DiagnosticsToolkit).pipe(
    Layer.provide(toToolkitHandlers(DiagnosticsToolkit, DiagnosticsCapabilities, [CurrentUser])),
  ),
  McpServer.toolkit(CodeMode.toolkit).pipe(
    Layer.provide(toCodeModeHandlers(CodeMode, [CurrentUser])),
  ),
).pipe(Layer.provide(McpTransportLayer));
