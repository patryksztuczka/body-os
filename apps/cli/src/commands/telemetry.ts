import { TelemetryService } from "@body-os/core/telemetry";
import { TelemetryDatabaseLayer } from "@body-os/database";
import { GarminConnect, GarminTelemetryProvider } from "@body-os/garmin";
import { Layer } from "effect";
import { Command } from "effect/cli";

import { TelemetryCommands } from "../telemetry/telemetry.command.ts";
import { DatabaseLayer } from "./db.ts";

const StoresLayer = TelemetryDatabaseLayer.pipe(Layer.provideMerge(DatabaseLayer));

const TelemetryLayer = TelemetryService.layer.pipe(
  Layer.provide(GarminTelemetryProvider.layerConfig),
  Layer.provide(StoresLayer),
);

const ConnectLayer = GarminConnect.layerConfig.pipe(Layer.provide(StoresLayer));

export const TelemetryCommand = Command.make("telemetry").pipe(
  Command.withDescription("Garmin Connect: connect, backfill and Sync status"),
  Command.withSubcommands([
    TelemetryCommands.connect.pipe(Command.provide(ConnectLayer)),
    TelemetryCommands.backfill.pipe(Command.provide(TelemetryLayer)),
    TelemetryCommands.status.pipe(Command.provide(TelemetryLayer)),
  ]),
);
