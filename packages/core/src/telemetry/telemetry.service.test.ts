import { UserId } from "@body-os/domain/identity/user";
import {
  Activity,
  ActivityId,
  DailyTelemetry,
  DailyTelemetryId,
  Day,
  ExternalActivityId,
  ProviderConnectionId,
} from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { TelemetryProviderAuthError } from "@body-os/domain/telemetry/telemetry.errors";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { ProviderConnectionStore } from "./provider-connection.store.ts";
import { TelemetryProvider } from "./telemetry-provider.ts";
import type { ProviderActivity, ProviderDailyTelemetry } from "./telemetry-provider.ts";
import { TelemetryStorageError } from "./telemetry.errors.ts";
import { TelemetryService } from "./telemetry.service.ts";
import { TelemetryStore } from "./telemetry.store.ts";

const alice = UserId.make("user-alice");

const sampleDay = Day.make("2026-11-10");

const sampleSecondDay = Day.make("2026-11-11");

const sampleThirdDay = Day.make("2026-11-12");

const sampleProviderDay = (day: Day): ProviderDailyTelemetry => ({
  day,
  payloadHash: `hash-${day}`,
  coreMetrics: {
    hrvAverage: 64,
    hrvSamples: [],
    restingHeartRate: 48,
    firstHalfNightHeartRate: 51,
    allDayStress: 24,
    nightStress: 14,
    firstHalfNightStress: 16,
    sleepDurationSeconds: 28200,
    sleepOnsetAt: DateTime.makeUnsafe("2026-11-09T22:45:00.000Z"),
    wakeAt: DateTime.makeUnsafe("2026-11-10T06:35:00.000Z"),
    skinTemperatureDeviationCelsius: 0.1,
    respirationRate: 13.4,
    steps: 10420,
    trainingLoad: 120,
  },
  secondaryMetrics: {
    deepSleepSeconds: 5400,
    lightSleepSeconds: 15600,
    remSleepSeconds: 6600,
    awakeSleepSeconds: 600,
    bodyBatteryHigh: 94,
    bodyBatteryLow: 28,
    bodyBatteryCharged: 68,
    bodyBatteryDrained: 62,
    sleepScore: 86,
  },
});

const sampleProviderActivity = (day: Day, suffix: string): ProviderActivity => ({
  externalActivityId: ExternalActivityId.make(`garmin-${suffix}`),
  day,
  activityType: "running",
  name: "Easy Zone 2 Run",
  startedAt: DateTime.makeUnsafe("2026-11-10T07:30:00.000Z"),
  endedAt: DateTime.makeUnsafe("2026-11-10T08:15:00.000Z"),
  durationSeconds: 2700,
  distanceMeters: 8000,
  averageHeartRate: 138,
  maxHeartRate: 152,
  trainingLoad: 120,
  aerobicTrainingEffect: 3.1,
  anaerobicTrainingEffect: 0.4,
  rawFitObjectKey: null,
});

const makeHappyLayer = (requestedRanges: Array<DayRange>) => {
  const MockProvider = Layer.mock(TelemetryProvider, {
    kind: "garmin",
    readRange: (_userId, range) => {
      requestedRanges.push(range);

      return Effect.succeed({
        days: [sampleProviderDay(range.from)],
        activities: [sampleProviderActivity(range.from, range.from)],
      });
    },
  });

  const MockStore = Layer.mock(TelemetryStore, {
    upsertDailyTelemetry: (records) =>
      Effect.succeed(
        records.map(
          (record, index) =>
            new DailyTelemetry({
              id: DailyTelemetryId.make(`00000000-0000-4000-8000-00000000000${index + 1}`),
              userId: record.userId,
              day: record.day,
              sourceProvider: record.sourceProvider,
              syncedAt: record.syncedAt,
              payloadHash: record.payloadHash,
              coreMetrics: record.coreMetrics,
              secondaryMetrics: record.secondaryMetrics,
            }),
        ),
      ),
    upsertActivities: (records) =>
      Effect.succeed(
        records.map(
          (record, index) =>
            new Activity({
              id: ActivityId.make(`00000000-0000-4000-8000-00000000010${index + 1}`),
              userId: record.userId,
              provider: record.provider,
              externalActivityId: record.externalActivityId,
              day: record.day,
              activityType: record.activityType,
              name: record.name,
              startedAt: record.startedAt,
              endedAt: record.endedAt,
              durationSeconds: record.durationSeconds,
              distanceMeters: record.distanceMeters,
              averageHeartRate: record.averageHeartRate,
              maxHeartRate: record.maxHeartRate,
              trainingLoad: record.trainingLoad,
              aerobicTrainingEffect: record.aerobicTrainingEffect,
              anaerobicTrainingEffect: record.anaerobicTrainingEffect,
              rawFitObjectKey: record.rawFitObjectKey,
              syncedAt: record.syncedAt,
            }),
        ),
      ),
    findDailyTelemetryByDay: () => Effect.succeedNone,
    listDailyTelemetry: () => Effect.succeed([]),
    listActivities: () => Effect.succeed([]),
  });

  const MockConnections = Layer.mock(ProviderConnectionStore, {
    markLastSynced: () => Effect.void,
    findByUserAndProvider: (userId, provider) =>
      Effect.succeedSome({
        id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000999"),
        userId,
        provider,
        encryptedCredentials: "ciphertext-never-exposed",
        encryptionIv: "iv-never-exposed",
        keyVersion: 1,
        status: "active",
        expiresAt: DateTime.makeUnsafe("2026-12-01T00:00:00.000Z"),
        connectedAt: DateTime.makeUnsafe("2026-11-01T00:00:00.000Z"),
        updatedAt: DateTime.makeUnsafe("2026-11-10T00:00:00.000Z"),
        lastSyncedAt: DateTime.makeUnsafe("2026-11-10T06:00:00.000Z"),
      }),
  });

  return TelemetryService.layer.pipe(
    Layer.provide(Layer.mergeAll(MockProvider, MockStore, MockConnections)),
  );
};

describe("TelemetryService", () => {
  const requestedRanges: Array<DayRange> = [];

  layer(makeHappyLayer(requestedRanges))("when provider and stores succeed", (it) => {
    it.effect("syncs a day range and records summary counts", () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(DateTime.makeUnsafe("2026-11-10T09:00:00.000Z").epochMilliseconds);
        const service = yield* TelemetryService;

        const summary = yield* service.sync(alice, { from: sampleDay, to: sampleDay });

        assert.strictEqual(summary.provider, "garmin");
        assert.strictEqual(summary.syncedDays, 1);
        assert.strictEqual(summary.syncedActivities, 1);
        assert.isTrue(
          DateTime.Equivalence(summary.syncedAt, DateTime.makeUnsafe("2026-11-10T09:00:00.000Z")),
        );
      }),
    );

    it.effect("backfills a range in bounded chunks", () =>
      Effect.gen(function* () {
        requestedRanges.length = 0;
        const service = yield* TelemetryService;

        const summary = yield* service.backfill(alice, { from: sampleDay, to: sampleThirdDay }, 2);

        assert.deepStrictEqual(requestedRanges, [
          { from: sampleDay, to: sampleSecondDay },
          { from: sampleThirdDay, to: sampleThirdDay },
        ]);
        assert.strictEqual(summary.syncedDays, 2);
        assert.strictEqual(summary.syncedActivities, 2);
      }),
    );

    it.effect("returns public connection metadata without ciphertext", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;
        const connection = yield* service.getProviderConnection(alice, "garmin");

        assert.isTrue(Option.isSome(connection));

        if (Option.isSome(connection)) {
          assert.strictEqual(connection.value.provider, "garmin");
          assert.strictEqual(connection.value.status, "active");
          assert.isFalse("encryptedCredentials" in connection.value);
        }
      }),
    );

    it.effect("rejects an inverted day range", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const error = yield* service
          .sync(alice, { from: sampleThirdDay, to: sampleDay })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "TelemetryInvalidDayRangeError");
      }),
    );
  });

  const ProviderAuthFailedLayer = TelemetryService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(TelemetryProvider, {
          kind: "garmin",
          readRange: () =>
            Effect.fail(
              new TelemetryProviderAuthError({
                provider: "garmin",
                reason: "oauth1 token revoked",
              }),
            ),
        }),
        Layer.mock(TelemetryStore, {}),
        Layer.mock(ProviderConnectionStore, {}),
      ),
    ),
  );

  layer(ProviderAuthFailedLayer)("when the provider rejects authorization", (it) => {
    it.effect("surfaces TelemetryProviderAuthError without writing", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const error = yield* service
          .sync(alice, { from: sampleDay, to: sampleDay })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "TelemetryProviderAuthError");
      }),
    );
  });

  const StoreDownLayer = TelemetryService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(TelemetryProvider, {
          kind: "garmin",
          readRange: () =>
            Effect.succeed({
              days: [sampleProviderDay(sampleDay)],
              activities: [],
            }),
        }),
        Layer.mock(TelemetryStore, {
          upsertDailyTelemetry: () =>
            Effect.fail(
              new TelemetryStorageError({
                operation: "upsertDailyTelemetry",
                cause: "connection refused",
              }),
            ),
        }),
        Layer.mock(ProviderConnectionStore, {}),
      ),
    ),
  );

  layer(StoreDownLayer)("when the telemetry store is down", (it) => {
    it.effect("surfaces TelemetryStorageError", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const error = yield* service
          .sync(alice, { from: sampleDay, to: sampleDay })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "TelemetryStorageError");
      }),
    );
  });
});
