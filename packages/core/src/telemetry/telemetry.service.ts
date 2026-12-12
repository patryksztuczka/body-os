import type { UserId } from "@body-os/domain/identity/user";
import {
  MetricSeries,
  MetricSeriesDay,
  ProviderConnection,
  SyncSummary,
} from "@body-os/domain/telemetry/telemetry";
import type {
  Activity,
  DailyTelemetry,
  Day,
  DayRange,
  ExternalActivityId,
  TelemetryCoverage,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import type {
  TelemetryDayRangeTooLongError,
  TelemetryInvalidDayRangeError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { Context, DateTime, Duration, Effect, Layer, Option, Predicate, Schedule } from "effect";

import {
  chunkDayRange,
  dayOf,
  lastDays,
  validateBoundedDayRange,
  validateDayRange,
} from "./day-range.ts";
import { FitArchiveStore, fitObjectKey } from "./fit-archive.store.ts";
import type { FitArchiveStoreApi } from "./fit-archive.store.ts";
import { ProviderConnectionStore } from "./provider-connection.store.ts";
import type { EncryptedProviderConnection } from "./provider-connection.store.ts";
import { TelemetryProvider } from "./telemetry-provider.ts";
import type { ProviderActivity } from "./telemetry-provider.ts";
import type {
  TelemetryProviderError,
  TelemetryServiceError,
  TelemetryStorageError,
} from "./telemetry.errors.ts";
import { TelemetryStore } from "./telemetry.store.ts";
import type { ActivityRecord, DailyTelemetryRecord } from "./telemetry.store.ts";

const SYNC_NOW_DEFAULT_DAYS = 3;

const SYNC_NOW_MAXIMUM_DAYS = 31;

const METRIC_SERIES_MAXIMUM_DAYS = 366;

const DEFAULT_BACKFILL_PAUSE = Duration.seconds(2);

const RATE_LIMIT_RETRIES = 3;

const RATE_LIMIT_BACKOFF = Duration.minutes(1);

const FIT_ARCHIVE_CONCURRENCY = 2;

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

const toMetricSeriesDay = ({ day, coreMetrics, secondaryMetrics }: DailyTelemetry) =>
  new MetricSeriesDay({
    day,
    core: {
      hrvAverage: coreMetrics.hrvAverage,
      restingHeartRate: coreMetrics.restingHeartRate,
      firstHalfNightHeartRate: coreMetrics.firstHalfNightHeartRate,
      allDayStress: coreMetrics.allDayStress,
      nightStress: coreMetrics.nightStress,
      firstHalfNightStress: coreMetrics.firstHalfNightStress,
      sleepDurationSeconds: coreMetrics.sleepDurationSeconds,
      sleepOnsetAt: coreMetrics.sleepOnsetAt,
      wakeAt: coreMetrics.wakeAt,
      skinTemperatureDeviationCelsius: coreMetrics.skinTemperatureDeviationCelsius,
      respirationRate: coreMetrics.respirationRate,
      steps: coreMetrics.steps,
      trainingLoad: coreMetrics.trainingLoad,
    },
    secondary: secondaryMetrics,
  });

const isRateLimited = (error: TelemetryServiceError): boolean =>
  Predicate.isTagged(error, "TelemetryProviderRateLimitedError");

export interface SyncNowRequest {
  readonly from?: Day | undefined;
  readonly to?: Day | undefined;
}

export interface BackfillOptions {
  readonly chunkDays?: number | undefined;
  readonly pause?: Duration.Duration | undefined;
}

export interface BackfillReport {
  readonly summary: SyncSummary;
  readonly chunks: ReadonlyArray<SyncSummary>;
}

export interface TelemetrySyncStatus {
  readonly connection: Option.Option<ProviderConnection>;
  readonly coverage: TelemetryCoverage;
}

export interface ScheduledSyncReport {
  readonly connections: number;
  readonly synced: number;
  readonly failed: number;
  readonly syncedUsers: ReadonlyArray<{
    readonly userId: UserId;
    readonly syncedActivities: number;
  }>;
}

export interface TelemetryServiceApi {
  readonly sync: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<SyncSummary, TelemetryServiceError>;
  readonly syncNow: (
    userId: UserId,
    request: SyncNowRequest,
  ) => Effect.Effect<SyncSummary, TelemetryServiceError | TelemetryDayRangeTooLongError>;
  readonly syncActiveConnections: (
    range: DayRange,
  ) => Effect.Effect<ScheduledSyncReport, TelemetryStorageError | TelemetryInvalidDayRangeError>;
  readonly backfill: (
    userId: UserId,
    range: DayRange,
    options?: BackfillOptions,
  ) => Effect.Effect<BackfillReport, TelemetryServiceError>;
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
  readonly getMetricSeries: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<
    MetricSeries,
    TelemetryStorageError | TelemetryInvalidDayRangeError | TelemetryDayRangeTooLongError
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
  readonly getSyncStatus: (
    userId: UserId,
  ) => Effect.Effect<TelemetrySyncStatus, TelemetryStorageError>;
}

export class TelemetryService extends Context.Service<TelemetryService, TelemetryServiceApi>()(
  "body-os/core/telemetry/TelemetryService",
  {
    make: Effect.gen(function* () {
      const provider = yield* TelemetryProvider;
      const telemetryStore = yield* TelemetryStore;
      const connectionStore = yield* ProviderConnectionStore;
      const fitArchive = yield* Effect.serviceOption(FitArchiveStore);

      const archiveActivityFile = (
        userId: UserId,
        archive: FitArchiveStoreApi,
        externalActivityId: ExternalActivityId,
      ): Effect.Effect<string | null> =>
        Effect.gen(function* () {
          const file = yield* provider.readActivityFile(userId, externalActivityId);

          if (Option.isNone(file)) return null;

          const key = fitObjectKey(userId, provider.kind, externalActivityId);

          yield* archive.put(key, file.value);

          return key;
        }).pipe(
          Effect.catch((error: TelemetryProviderError) =>
            Effect.logWarning("Activity file was not archived", {
              userId,
              externalActivityId,
              error,
            }).pipe(Effect.as(null)),
          ),
        );

      const archiveActivityFiles = (
        userId: UserId,
        range: DayRange,
        activities: ReadonlyArray<ProviderActivity>,
      ): Effect.Effect<ReadonlyMap<ExternalActivityId, string>, TelemetryStorageError> =>
        Effect.gen(function* () {
          const keys = new Map<ExternalActivityId, string>();

          if (Option.isNone(fitArchive) || activities.length === 0) return keys;

          const stored = yield* telemetryStore.listActivities(userId, range);

          for (const activity of stored) {
            if (activity.rawFitObjectKey !== null) {
              keys.set(activity.externalActivityId, activity.rawFitObjectKey);
            }
          }

          const missing = activities.filter(
            (activity) =>
              activity.rawFitObjectKey === null && !keys.has(activity.externalActivityId),
          );

          const archived = yield* Effect.forEach(
            missing,
            (activity) =>
              archiveActivityFile(userId, fitArchive.value, activity.externalActivityId).pipe(
                Effect.map((key) => [activity.externalActivityId, key] as const),
              ),
            { concurrency: FIT_ARCHIVE_CONCURRENCY },
          );

          for (const [externalActivityId, key] of archived) {
            if (key !== null) keys.set(externalActivityId, key);
          }

          return keys;
        });

      const syncRangeInternal = (userId: UserId, range: DayRange) =>
        Effect.gen(function* () {
          const batch = yield* provider.readRange(userId, range);
          const archivedKeys = yield* archiveActivityFiles(userId, range, batch.activities);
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
            calories: item.calories,
            hrZone1Seconds: item.hrZone1Seconds,
            hrZone2Seconds: item.hrZone2Seconds,
            hrZone3Seconds: item.hrZone3Seconds,
            hrZone4Seconds: item.hrZone4Seconds,
            hrZone5Seconds: item.hrZone5Seconds,
            elevationGainMeters: item.elevationGainMeters,
            averagePowerWatts: item.averagePowerWatts,
            rawFitObjectKey:
              item.rawFitObjectKey ?? archivedKeys.get(item.externalActivityId) ?? null,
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

      const syncNow = Effect.fn("TelemetryService.syncNow")(function* (
        userId: UserId,
        request: SyncNowRequest,
      ) {
        const to = request.to ?? dayOf(yield* DateTime.now);
        const from = request.from ?? lastDays(to, SYNC_NOW_DEFAULT_DAYS).from;

        const range = yield* Effect.fromResult(
          validateBoundedDayRange(from, to, SYNC_NOW_MAXIMUM_DAYS),
        );

        return yield* syncRangeInternal(userId, range);
      });

      const syncActiveConnections = Effect.fn("TelemetryService.syncActiveConnections")(function* (
        range: DayRange,
      ) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));
        const connections = yield* connectionStore.listActive(provider.kind);

        const outcomes = yield* Effect.forEach(connections, (connection) =>
          syncRangeInternal(connection.userId, validRange).pipe(
            Effect.map(({ syncedActivities }) =>
              Option.some({ userId: connection.userId, syncedActivities }),
            ),
            Effect.catch((error: TelemetryProviderError) =>
              Effect.logWarning("Scheduled telemetry sync failed", {
                userId: connection.userId,
                provider: provider.kind,
                error,
              }).pipe(Effect.as(Option.none())),
            ),
          ),
        );

        const syncedUsers = outcomes.flatMap(Option.toArray);

        return {
          connections: connections.length,
          synced: syncedUsers.length,
          failed: connections.length - syncedUsers.length,
          syncedUsers,
        };
      });

      const backfill = Effect.fn("TelemetryService.backfill")(function* (
        userId: UserId,
        range: DayRange,
        options: BackfillOptions = {},
      ) {
        const validRange = yield* Effect.fromResult(validateDayRange(range.from, range.to));
        const chunks = chunkDayRange(validRange, options.chunkDays);
        const pause = options.pause ?? DEFAULT_BACKFILL_PAUSE;
        const summaries: Array<SyncSummary> = [];

        for (const [index, chunk] of chunks.entries()) {
          if (index > 0 && !Duration.isZero(pause)) {
            yield* Effect.sleep(pause);
          }

          const summary = yield* syncRangeInternal(userId, chunk).pipe(
            Effect.retry({
              times: RATE_LIMIT_RETRIES,
              schedule: Schedule.exponential(RATE_LIMIT_BACKOFF),
              while: isRateLimited,
            }),
          );

          summaries.push(summary);

          yield* Effect.logInfo("Telemetry backfill chunk synced", {
            chunk: index + 1,
            chunks: chunks.length,
            from: chunk.from,
            to: chunk.to,
            syncedDays: summary.syncedDays,
            syncedActivities: summary.syncedActivities,
          });
        }

        const last = summaries.at(-1);

        return {
          summary: new SyncSummary({
            provider: provider.kind,
            range: validRange,
            syncedDays: summaries.reduce((total, chunk) => total + chunk.syncedDays, 0),
            syncedActivities: summaries.reduce((total, chunk) => total + chunk.syncedActivities, 0),
            syncedAt: last === undefined ? yield* DateTime.now : last.syncedAt,
          }),
          chunks: summaries,
        };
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

      const getMetricSeries = Effect.fn("TelemetryService.getMetricSeries")(function* (
        userId: UserId,
        range: DayRange,
      ) {
        const validRange = yield* Effect.fromResult(
          validateBoundedDayRange(range.from, range.to, METRIC_SERIES_MAXIMUM_DAYS),
        );

        const days = yield* telemetryStore.listDailyTelemetry(userId, validRange);

        return new MetricSeries({ range: validRange, days: days.map(toMetricSeriesDay) });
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

      const getSyncStatus = Effect.fn("TelemetryService.getSyncStatus")(function* (userId: UserId) {
        const connection = yield* connectionStore.findByUserAndProvider(userId, provider.kind);
        const coverage = yield* telemetryStore.findCoverage(userId);

        return { connection: Option.map(connection, toPublicConnection), coverage };
      });

      return {
        sync,
        syncNow,
        syncActiveConnections,
        backfill,
        getDailyTelemetry,
        listDailyTelemetry,
        getMetricSeries,
        listActivities,
        getProviderConnection,
        getSyncStatus,
      };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
