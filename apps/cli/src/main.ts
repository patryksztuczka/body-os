#!/usr/bin/env node
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect } from "effect";
import { Command } from "effect/cli";

import { DbCommand } from "./commands/db.ts";
import { HealthCommand } from "./commands/health.ts";
import { NutritionCommand } from "./commands/nutrition.ts";
import { OpenApiCommand } from "./commands/openapi.ts";
import { TelemetryCommand } from "./commands/telemetry.ts";
import { TrainingCommand } from "./commands/training.ts";
import { UserCommand } from "./commands/user.ts";

Command.make("body-os").pipe(
  Command.withDescription("body-os command line"),
  Command.withSubcommands([
    DbCommand,
    OpenApiCommand,
    HealthCommand,
    NutritionCommand,
    TelemetryCommand,
    TrainingCommand,
    UserCommand,
  ]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
