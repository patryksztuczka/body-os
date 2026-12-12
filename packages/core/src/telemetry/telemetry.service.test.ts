import { UserId } from "@body-os/domain/identity/user";
import {
  Activity,
  ActivityId,
  DailyTelemetry,
  DailyTelemetryId,
  Day,
  ExternalActivityId,
  ProviderConnectionId,
  TelemetryCoverage,
} from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Duration, Effect, Fiber, Layer, Option } from "effect";
import { TestClock } from "effect/testing";

import { FitArchiveStore } from "./fit-archive.store.ts";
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
    activeKilocalories: 620,
    moderateIntensityMinutes: 35,
    vigorousIntensityMinutes: 20,
    highStressSeconds: 1800,
    sleepAwakeCount: 2,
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
  calories: 540,
  hrZone1Seconds: 300,
  hrZone2Seconds: 1500,
  hrZone3Seconds: 700,
  hrZone4Seconds: 180,
  hrZone5Seconds: 20,
  elevationGainMeters: 85,
  averagePowerWatts: 245,
  rawFitObjectKey: null,
});

const makeHappyLayer = (requestedRanges: Array<DayRange>) => {
  let latestDays: ReadonlyArray<DailyTelemetry> = [];
  let latestActivities: ReadonlyArray<Activity> = [];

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
      Effect.sync(() => {
        latestDays = records.map(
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
        );

        return latestDays;
      }),
    upsertActivities: (records) =>
      Effect.sync(() => {
        latestActivities = records.map(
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
              calories: record.calories,
              hrZone1Seconds: record.hrZone1Seconds,
              hrZone2Seconds: record.hrZone2Seconds,
              hrZone3Seconds: record.hrZone3Seconds,
              hrZone4Seconds: record.hrZone4Seconds,
              hrZone5Seconds: record.hrZone5Seconds,
              elevationGainMeters: record.elevationGainMeters,
              averagePowerWatts: record.averagePowerWatts,
              rawFitObjectKey: record.rawFitObjectKey,
              syncedAt: record.syncedAt,
            }),
        );

        return latestActivities;
      }),
    findDailyTelemetryByDay: () => Effect.succeedNone,
    listDailyTelemetry: () => Effect.sync(() => latestDays),
    listActivities: () => Effect.sync(() => latestActivities),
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

    it.effect("passes extended secondary metrics and activity metrics through sync and reads", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        yield* service.sync(alice, { from: sampleDay, to: sampleDay });

        const series = yield* service.getMetricSeries(alice, { from: sampleDay, to: sampleDay });
        const activities = yield* service.listActivities(alice, { from: sampleDay, to: sampleDay });

        assert.strictEqual(series.days[0]?.secondary.activeKilocalories, 620);
        assert.strictEqual(series.days[0]?.secondary.moderateIntensityMinutes, 35);
        assert.strictEqual(series.days[0]?.secondary.vigorousIntensityMinutes, 20);
        assert.strictEqual(series.days[0]?.secondary.highStressSeconds, 1800);
        assert.strictEqual(series.days[0]?.secondary.sleepAwakeCount, 2);
        assert.strictEqual(activities[0]?.calories, 540);
        assert.strictEqual(activities[0]?.hrZone1Seconds, 300);
        assert.strictEqual(activities[0]?.hrZone2Seconds, 1500);
        assert.strictEqual(activities[0]?.hrZone3Seconds, 700);
        assert.strictEqual(activities[0]?.hrZone4Seconds, 180);
        assert.strictEqual(activities[0]?.hrZone5Seconds, 20);
        assert.strictEqual(activities[0]?.elevationGainMeters, 85);
        assert.strictEqual(activities[0]?.averagePowerWatts, 245);
      }),
    );

    it.effect("backfills a range in bounded chunks, pausing between them", () =>
      Effect.gen(function* () {
        requestedRanges.length = 0;
        const service = yield* TelemetryService;

        const fiber = yield* service
          .backfill(
            alice,
            { from: sampleDay, to: sampleThirdDay },
            { chunkDays: 2, pause: Duration.seconds(5) },
          )
          .pipe(Effect.forkChild);

        yield* TestClock.adjust(Duration.seconds(4));
        const beforePause = requestedRanges.length;
        yield* TestClock.adjust(Duration.seconds(1));
        const report = yield* Fiber.join(fiber);

        assert.strictEqual(beforePause, 1);
        assert.deepStrictEqual(requestedRanges, [
          { from: sampleDay, to: sampleSecondDay },
          { from: sampleThirdDay, to: sampleThirdDay },
        ]);
        assert.strictEqual(report.chunks.length, 2);
        assert.strictEqual(report.summary.syncedDays, 2);
        assert.strictEqual(report.summary.syncedActivities, 2);
        assert.deepStrictEqual(report.summary.range, { from: sampleDay, to: sampleThirdDay });
      }),
    );

    it.effect("syncs the last 3 Days up to today when no range is given", () =>
      Effect.gen(function* () {
        requestedRanges.length = 0;
        yield* TestClock.setTime(DateTime.makeUnsafe("2026-11-12T21:00:00.000Z").epochMilliseconds);
        const service = yield* TelemetryService;

        const summary = yield* service.syncNow(alice, {});

        assert.deepStrictEqual(requestedRanges, [{ from: sampleDay, to: sampleThirdDay }]);
        assert.deepStrictEqual(summary.range, { from: sampleDay, to: sampleThirdDay });
      }),
    );

    it.effect("refuses a Sync longer than 31 Days", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const error = yield* service
          .syncNow(alice, { from: Day.make("2026-01-01"), to: Day.make("2026-02-01") })
          .pipe(Effect.flip);

        assert.strictEqual(error._tag, "TelemetryDayRangeTooLongError");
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

  const bob = UserId.make("user-bob");

  const connectionOf = (userId: UserId) => ({
    id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000998"),
    userId,
    provider: "garmin" as const,
    encryptedCredentials: "ciphertext",
    encryptionIv: "iv",
    keyVersion: 1,
    status: "active" as const,
    expiresAt: null,
    connectedAt: DateTime.makeUnsafe("2026-11-01T00:00:00.000Z"),
    updatedAt: DateTime.makeUnsafe("2026-11-01T00:00:00.000Z"),
    lastSyncedAt: null,
  });

  const storedDay = (day: Day) => {
    const provided = sampleProviderDay(day);

    return new DailyTelemetry({
      id: DailyTelemetryId.make("00000000-0000-4000-8000-000000000201"),
      userId: alice,
      day,
      sourceProvider: "garmin",
      syncedAt: DateTime.makeUnsafe("2026-11-12T09:00:00.000Z"),
      payloadHash: provided.payloadHash,
      coreMetrics: provided.coreMetrics,
      secondaryMetrics: provided.secondaryMetrics,
    });
  };

  const archivedKeys: Array<string> = [];

  const ScheduledLayer = TelemetryService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(TelemetryProvider, {
          kind: "garmin",
          readRange: (userId, range) =>
            userId === bob
              ? Effect.fail(
                  new TelemetryProviderConnectionNotFoundError({ userId, provider: "garmin" }),
                )
              : Effect.succeed({
                  days: [sampleProviderDay(range.from)],
                  activities: [sampleProviderActivity(range.from, "scheduled")],
                }),
          readActivityFile: () => Effect.succeedSome(new Uint8Array([80, 75, 3, 4])),
        }),
        Layer.mock(TelemetryStore, {
          upsertDailyTelemetry: (records) =>
            Effect.succeed(records.map((record) => storedDay(record.day))),
          upsertActivities: (records) =>
            Effect.succeed(
              records.map(
                (record) =>
                  new Activity({
                    id: ActivityId.make("00000000-0000-4000-8000-000000000301"),
                    ...record,
                  }),
              ),
            ),
          listActivities: () => Effect.succeed([]),
          listDailyTelemetry: (_userId, range) => Effect.succeed([storedDay(range.from)]),
          findCoverage: () =>
            Effect.succeed(
              new TelemetryCoverage({
                firstDay: sampleDay,
                lastDay: sampleThirdDay,
                dayCount: 3,
                activityCount: 1,
              }),
            ),
        }),
        Layer.mock(ProviderConnectionStore, {
          listActive: () => Effect.succeed([connectionOf(alice), connectionOf(bob)]),
          findByUserAndProvider: (userId) => Effect.succeedSome(connectionOf(userId)),
          markLastSynced: () => Effect.void,
        }),
        Layer.mock(FitArchiveStore, {
          put: (key) => Effect.sync(() => archivedKeys.push(key)),
        }),
      ),
    ),
  );

  layer(ScheduledLayer)("when several Users are connected", (it) => {
    it.effect("syncs every active connection and counts the failures", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const report = yield* service.syncActiveConnections({ from: sampleDay, to: sampleDay });

        assert.deepStrictEqual(report, {
          connections: 2,
          synced: 1,
          failed: 1,
          syncedUsers: [{ userId: alice, syncedActivities: 1 }],
        });
      }),
    );

    it.effect("archives the activity file of a new Activity", () =>
      Effect.gen(function* () {
        archivedKeys.length = 0;
        const service = yield* TelemetryService;

        yield* service.sync(alice, { from: sampleDay, to: sampleDay });

        assert.deepStrictEqual(archivedKeys, ["telemetry/garmin/user-alice/garmin-scheduled.zip"]);
      }),
    );

    it.effect("serves Core and Secondary Metrics apart, without HRV samples", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const series = yield* service.getMetricSeries(alice, {
          from: sampleDay,
          to: sampleThirdDay,
        });

        assert.strictEqual(series.days.length, 1);
        assert.strictEqual(series.days[0]?.core.hrvAverage, 64);
        assert.isFalse("hrvSamples" in (series.days[0]?.core ?? {}));
        assert.strictEqual(series.days[0]?.secondary.sleepScore, 86);
        assert.strictEqual(series.days[0]?.secondary.activeKilocalories, 620);
        assert.strictEqual(series.days[0]?.secondary.moderateIntensityMinutes, 35);
        assert.strictEqual(series.days[0]?.secondary.vigorousIntensityMinutes, 20);
        assert.strictEqual(series.days[0]?.secondary.highStressSeconds, 1800);
        assert.strictEqual(series.days[0]?.secondary.sleepAwakeCount, 2);
      }),
    );

    it.effect("reports the connection and the stored coverage", () =>
      Effect.gen(function* () {
        const service = yield* TelemetryService;

        const status = yield* service.getSyncStatus(alice);

        assert.isTrue(Option.isSome(status.connection));
        assert.strictEqual(status.coverage.dayCount, 3);
        assert.strictEqual(status.coverage.lastDay, sampleThirdDay);
      }),
    );
  });
});
