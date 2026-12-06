import { UserRepository } from "@body-os/database";
import { Layer } from "effect";
import { Command } from "effect/cli";

import { UserCommands } from "../user/user.command.ts";
import { DatabaseLayer } from "./db.ts";

const UserStoreLayer = UserRepository.layer.pipe(Layer.provide(DatabaseLayer));

export const UserCommand = Command.make("user").pipe(
  Command.withDescription("Add a User or change their password; BodyOS has no Sign-up page"),
  Command.withSubcommands([
    UserCommands.create.pipe(Command.provide(UserStoreLayer)),
    UserCommands.setPassword.pipe(Command.provide(UserStoreLayer)),
  ]),
);
