import type { UserId } from "@body-os/domain/identity/user";
import { ProviderConnection, SyncSummary } from "@body-os/domain/telemetry/telemetry";
import type {
  Activity,
  DailyTelemetry,
  Day,
  DayRange,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import type { TelemetryInvalidDayRangeError } from "@body-os/domain/telemetry/telemetry.errors";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import { chunkDayRange, validateDayRange } from "./day-range.ts";
import { ProviderConnectionStore } from "./provider-connection.store.ts";
import type { EncryptedProviderConnection } from "./provider-connection.store.ts";
import { TelemetryProvider } from "./telemetry-provider.ts";
import type { TelemetryServiceError, TelemetryStorageError } from "./telemetry.errors.ts";
import { TelemetryStore } from "./telemetry.store.ts";
import type { ActivityRecord, DailyTelemetryRecord } from "./telemetry.store.ts";

const toPublicConnection = (connection: EncryptedProviderConnection): ProviderConnection =>
  new ProviderConnection({
    id: connection.id,
    userId: connection.userId,
    provider: connection.provider,
    status: connection.status,
    expiresAt: connection.expiresAt,
    connectedAt: connection.connectedAt,
    updatedAt: connection.updatedAt,
    lastSyncedAt: connection.lastSyncedAt,
  });

export interface TelemetryServiceApi {
  readonly sync: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<SyncSummary, TelemetryServiceError>;
  readonly backfill: (
    userId: UserId,
    range: DayRange,
    maxDaysPerChunk?: number,
  ) => Effect.Effect<SyncSummary, TelemetryServiceError>;
  readonly getDailyTelemetry: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<Option.Option<DailyTelemetry>, TelemetryStorageError>;
  readonly listDailyTelemetry: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<
    ReadonlyArray<DailyTelemetry>,
    TelemetryStorageError | TelemetryInvalidDayRangeError
  >;
  readonly listActivities: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<
    ReadonlyArray<Activity>,
    TelemetryStorageError | TelemetryInvalidDayRangeError
  >;
  readonly getProviderConnection: (
    userId: UserId,
    provider: TelemetryProviderKind,
  ) => Effect.Effect<Option.Option<ProviderConnection>, TelemetryStorageError>;
}

export class TelemetryService extends Context.Service<TelemetryService, TelemetryServiceApi>()(
  "body-os/core/telemetry/TelemetryService",
  {
    make: Effect.gen(function* () {
      const provider = yield* TelemetryProvider;
      const telemetryStore = yield* TelemetryStore;
      const connectionStore = yield* ProviderConnectionStore;

      const syncRangeInternal = (userId: UserId, range: DayRange) =>
        Effect.gen(function* () {
          const batch = yield* provider.readRange(userId, range);
          const syncedAt = yield* DateTime.now;

          const dayRecords: ReadonlyArray<DailyTelemetryRecord> = batch.days.map((item) => ({
            userId,
            day: item.day,
            sourceProvider: provider.kind,
            syncedAt,
            payloadHash: item.payloadHash,
            coreMetrics: item.coreMetrics,
            secondaryMetrics: item.secondaryMetrics,
          }));

          const activityRecords: ReadonlyArray<ActivityRecord> = batch.activities.map((item) => ({
            userId,
            provider: provider.kind,
            externalActivityId: item.externalActivityId,
            day: item.day,
            activityType: item.activityType,
            name: item.name,
            startedAt: item.startedAt,
            endedAt: item.endedAt,
            durationSeconds: item.durationSeconds,
            distanceMeters: item.distanceMeters,
            averageHeartRate: item.averageHeartRate,
            maxHeartRate: item.maxHeartRate,
            trainingLoad: item.trainingLoad,
            aerobicTrainingEffect: item.aerobicTrainingEffect,
            anaerobicTrainingEffect: item.anaerobicTrainingEffect,
            rawFitObjectKey: item.rawFitObjectKey,
            syncedAt,
          }));

          const persistedDays =
            dayRecords.length > 0 ? yield* telemetryStore.upsertDailyTelemetry(dayRecords) : [];

          const persistedActivities =
            activityRecords.length > 0
              ? yield* telemetryStore.upsertActivities(activityRecords)
              : [];

          yield* connectionStore.markLastSynced(userId, provider.kind, syncedAt);

          return new SyncSummary({
            provider: provider.kind,
            range,
            syncedDays: persistedDays.length,
            syncedActivities: persistedActivities.length,
            syncedAt,
          });
        });

      const sync = Effect.fn("TelemetryService.sync")(function* (userId: UserId, range: DayRange) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));

        return yield* syncRangeInternal(userId, validRange);
      });

      const backfill = Effect.fn("TelemetryService.backfill")(function* (
        userId: UserId,
        range: DayRange,
        maxDaysPerChunk?: number,
      ) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));
        const chunks = chunkDayRange(validRange, maxDaysPerChunk);

        let syncedDays = 0;
        let syncedActivities = 0;
        let syncedAt = yield* DateTime.now;

        for (const chunk of chunks) {
          const summary = yield* syncRangeInternal(userId, chunk);
          syncedDays += summary.syncedDays;
          syncedActivities += summary.syncedActivities;
          syncedAt = summary.syncedAt;
        }

        return new SyncSummary({
          provider: provider.kind,
          range: validRange,
          syncedDays,
          syncedActivities,
          syncedAt,
        });
      });

      const getDailyTelemetry = Effect.fn("TelemetryService.getDailyTelemetry")(function* (
        userId: UserId,
        day: Day,
      ) {
        return yield* telemetryStore.findDailyTelemetryByDay(userId, day);
      });

      const listDailyTelemetry = Effect.fn("TelemetryService.listDailyTelemetry")(function* (
        userId: UserId,
        range: DayRange,
      ) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));

        return yield* telemetryStore.listDailyTelemetry(userId, validRange);
      });

      const listActivities = Effect.fn("TelemetryService.listActivities")(function* (
        userId: UserId,
        range: DayRange,
      ) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));

        return yield* telemetryStore.listActivities(userId, validRange);
      });

      const getProviderConnection = Effect.fn("TelemetryService.getProviderConnection")(function* (
        userId: UserId,
        providerKind: TelemetryProviderKind,
      ) {
        const connection = yield* connectionStore.findByUserAndProvider(userId, providerKind);

        return Option.map(connection, toPublicConnection);
      });

      return {
        sync,
        backfill,
        getDailyTelemetry,
        listDailyTelemetry,
        listActivities,
        getProviderConnection,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
