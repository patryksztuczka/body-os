import { TrainingService } from "@body-os/core/training";
import { TelemetryDatabaseLayer, TrainingRepository } from "@body-os/database";
import { GarminWorkoutSyncProvider } from "@body-os/garmin";
import { Layer } from "effect";
import { Command } from "effect/cli";

import { TrainingCommands } from "../training/training.command.ts";
import { DatabaseLayer } from "./db.ts";

const StoresLayer = Layer.mergeAll(TrainingRepository.layer, TelemetryDatabaseLayer).pipe(
  Layer.provide(DatabaseLayer),
);

const TrainingLayer = TrainingService.layer.pipe(
  Layer.provide(GarminWorkoutSyncProvider.layerConfig),
  Layer.provide(StoresLayer),
);

export const TrainingCommand = Command.make("training").pipe(
  Command.withDescription("Garmin workouts: pull recorded sets, push Planned Workouts"),
  Command.withSubcommands([TrainingCommands.pull, TrainingCommands.push, TrainingCommands.drafts]),
  Command.provide(TrainingLayer),
);
