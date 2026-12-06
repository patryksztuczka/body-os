export {
  addDays,
  chunkDayRange,
  countDays,
  dayOf,
  enumerateDays,
  lastDays,
  nextDay,
  validateBoundedDayRange,
  validateDayRange,
} from "./day-range.ts";

export { FitArchiveStore, fitObjectKey } from "./fit-archive.store.ts";

export type { FitArchiveStoreApi } from "./fit-archive.store.ts";

export { ProviderConnectionStore } from "./provider-connection.store.ts";

export type {
  EncryptedProviderConnection,
  ProviderConnectionStoreApi,
  UpsertProviderConnectionInput,
} from "./provider-connection.store.ts";

export { TelemetryProvider } from "./telemetry-provider.ts";

export type {
  ProviderActivity,
  ProviderDailyTelemetry,
  TelemetryProviderApi,
  TelemetrySyncBatch,
} from "./telemetry-provider.ts";

export { TelemetryCredentialError, TelemetryStorageError } from "./telemetry.errors.ts";

export type { TelemetryProviderError, TelemetryServiceError } from "./telemetry.errors.ts";

export { TelemetryService } from "./telemetry.service.ts";

export type {
  BackfillOptions,
  BackfillReport,
  ScheduledSyncReport,
  SyncNowRequest,
  TelemetryServiceApi,
  TelemetrySyncStatus,
} from "./telemetry.service.ts";

export { TelemetryStore } from "./telemetry.store.ts";

export type { ActivityRecord, DailyTelemetryRecord, TelemetryStoreApi } from "./telemetry.store.ts";
