import type { UserId } from "@body-os/domain/identity/user";
import type {
  Activity,
  DailyCoreMetrics,
  DailySecondaryMetrics,
  DailyTelemetry,
  Day,
  DayRange,
  ExternalActivityId,
  TelemetryCoverage,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { TelemetryStorageError } from "./telemetry.errors.ts";

export interface DailyTelemetryRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly sourceProvider: TelemetryProviderKind;
  readonly syncedAt: DateTime.Utc;
  readonly payloadHash: string | null;
  readonly coreMetrics: DailyCoreMetrics;
  readonly secondaryMetrics: DailySecondaryMetrics;
}

export interface ActivityRecord {
  readonly userId: UserId;
  readonly provider: TelemetryProviderKind;
  readonly externalActivityId: ExternalActivityId;
  readonly day: Day;
  readonly activityType: string;
  readonly name: string | null;
  readonly startedAt: DateTime.Utc;
  readonly endedAt: DateTime.Utc | null;
  readonly durationSeconds: number | null;
  readonly distanceMeters: number | null;
  readonly averageHeartRate: number | null;
  readonly maxHeartRate: number | null;
  readonly trainingLoad: number | null;
  readonly aerobicTrainingEffect: number | null;
  readonly anaerobicTrainingEffect: number | null;
  readonly calories: number | null;
  readonly hrZone1Seconds: number | null;
  readonly hrZone2Seconds: number | null;
  readonly hrZone3Seconds: number | null;
  readonly hrZone4Seconds: number | null;
  readonly hrZone5Seconds: number | null;
  readonly elevationGainMeters: number | null;
  readonly averagePowerWatts: number | null;
  readonly rawFitObjectKey: string | null;
  readonly syncedAt: DateTime.Utc;
}

export interface TelemetryStoreApi {
  readonly upsertDailyTelemetry: (
    records: ReadonlyArray<DailyTelemetryRecord>,
  ) => Effect.Effect<ReadonlyArray<DailyTelemetry>, TelemetryStorageError>;
  readonly upsertActivities: (
    records: ReadonlyArray<ActivityRecord>,
  ) => Effect.Effect<ReadonlyArray<Activity>, TelemetryStorageError>;
  readonly findDailyTelemetryByDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<Option.Option<DailyTelemetry>, TelemetryStorageError>;
  readonly listDailyTelemetry: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<ReadonlyArray<DailyTelemetry>, TelemetryStorageError>;
  readonly listActivities: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<ReadonlyArray<Activity>, TelemetryStorageError>;
  readonly findCoverage: (
    userId: UserId,
  ) => Effect.Effect<TelemetryCoverage, TelemetryStorageError>;
}

export class TelemetryStore extends Context.Service<TelemetryStore, TelemetryStoreApi>()(
  "body-os/core/telemetry/TelemetryStore",
) {}
