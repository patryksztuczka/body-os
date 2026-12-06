import type { UserId } from "@body-os/domain/identity/user";
import type {
  ProviderConnectionId,
  ProviderConnectionStatus,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { TelemetryStorageError } from "./telemetry.errors.ts";

export interface EncryptedProviderConnection {
  readonly id: ProviderConnectionId;
  readonly userId: UserId;
  readonly provider: TelemetryProviderKind;
  readonly encryptedCredentials: string;
  readonly encryptionIv: string;
  readonly keyVersion: number;
  readonly status: ProviderConnectionStatus;
  readonly expiresAt: DateTime.Utc | null;
  readonly connectedAt: DateTime.Utc;
  readonly updatedAt: DateTime.Utc;
  readonly lastSyncedAt: DateTime.Utc | null;
}

export interface UpsertProviderConnectionInput {
  readonly userId: UserId;
  readonly provider: TelemetryProviderKind;
  readonly encryptedCredentials: string;
  readonly encryptionIv: string;
  readonly keyVersion: number;
  readonly status: ProviderConnectionStatus;
  readonly expiresAt: DateTime.Utc | null;
  readonly now: DateTime.Utc;
}

export interface ProviderConnectionStoreApi {
  readonly findByUserAndProvider: (
    userId: UserId,
    provider: TelemetryProviderKind,
  ) => Effect.Effect<Option.Option<EncryptedProviderConnection>, TelemetryStorageError>;
  readonly listActive: (
    provider: TelemetryProviderKind,
  ) => Effect.Effect<ReadonlyArray<EncryptedProviderConnection>, TelemetryStorageError>;
  readonly upsert: (
    input: UpsertProviderConnectionInput,
  ) => Effect.Effect<EncryptedProviderConnection, TelemetryStorageError>;
  readonly updateStatus: (
    userId: UserId,
    provider: TelemetryProviderKind,
    status: ProviderConnectionStatus,
    updatedAt: DateTime.Utc,
  ) => Effect.Effect<void, TelemetryStorageError>;
  readonly markLastSynced: (
    userId: UserId,
    provider: TelemetryProviderKind,
    syncedAt: DateTime.Utc,
  ) => Effect.Effect<void, TelemetryStorageError>;
  readonly remove: (
    userId: UserId,
    provider: TelemetryProviderKind,
  ) => Effect.Effect<boolean, TelemetryStorageError>;
}

export class ProviderConnectionStore extends Context.Service<
  ProviderConnectionStore,
  ProviderConnectionStoreApi
>()("body-os/core/telemetry/ProviderConnectionStore") {}
