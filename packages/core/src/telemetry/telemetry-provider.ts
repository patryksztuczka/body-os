import type { UserId } from "@body-os/domain/identity/user";
import type {
  DailyCoreMetrics,
  DailySecondaryMetrics,
  Day,
  DayRange,
  ExternalActivityId,
  TelemetryProviderKind,
} from "@body-os/domain/telemetry/telemetry";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { TelemetryProviderError } from "./telemetry.errors.ts";

export interface ProviderDailyTelemetry {
  readonly day: Day;
  readonly payloadHash: string | null;
  readonly coreMetrics: DailyCoreMetrics;
  readonly secondaryMetrics: DailySecondaryMetrics;
}

export interface ProviderActivity {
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
}

export interface TelemetrySyncBatch {
  readonly days: ReadonlyArray<ProviderDailyTelemetry>;
  readonly activities: ReadonlyArray<ProviderActivity>;
}

export interface TelemetryProviderApi {
  readonly kind: TelemetryProviderKind;
  readonly readRange: (
    userId: UserId,
    range: DayRange,
  ) => Effect.Effect<TelemetrySyncBatch, TelemetryProviderError>;
  readonly readActivityFile: (
    userId: UserId,
    externalActivityId: ExternalActivityId,
  ) => Effect.Effect<Option.Option<Uint8Array>, TelemetryProviderError>;
}

export class TelemetryProvider extends Context.Service<TelemetryProvider, TelemetryProviderApi>()(
  "body-os/core/telemetry/TelemetryProvider",
) {}
