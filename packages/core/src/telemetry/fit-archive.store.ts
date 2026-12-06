import type { UserId } from "@body-os/domain/identity/user";
import type {
  ExternalActivityId,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import { Context } from "effect";
import type { Effect } from "effect";

import type { TelemetryStorageError } from "./telemetry.errors.ts";

export interface FitArchiveStoreApi {
  readonly put: (key: string, file: Uint8Array) => Effect.Effect<void, TelemetryStorageError>;
}

export class FitArchiveStore extends Context.Service<FitArchiveStore, FitArchiveStoreApi>()(
  "body-os/core/telemetry/FitArchiveStore",
) {}

export const fitObjectKey = (
  userId: UserId,
  provider: TelemetryProviderKind,
  externalActivityId: ExternalActivityId,
): string =>
  `telemetry/${provider}/${encodeURIComponent(userId)}/${encodeURIComponent(externalActivityId)}.zip`;
