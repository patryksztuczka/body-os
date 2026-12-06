import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { CheckIns } from "@body-os/client-runtime/context";
import type { CheckInsApi } from "@body-os/client-runtime/context";
import {
  Consents,
  McpClientDirectory,
  SignInMethodsClient,
} from "@body-os/client-runtime/identity";
import { BUILT_IN_TAGS } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { Effect, Layer } from "effect";

export const clientsWith = (checkIns: Partial<CheckInsApi>): ClientLayer =>
  Layer.mergeAll(
    Layer.mock(CheckIns, checkIns),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(Consents, {}),
  );

export const nothingLogged: ClientLayer = clientsWith({
  get: (day) => Effect.fail(new CheckInNotFoundError({ day })),
  listTags: Effect.succeed(BUILT_IN_TAGS),
});
