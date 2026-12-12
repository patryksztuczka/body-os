import {
  ProviderConnectionStore,
  TelemetryProvider,
  TelemetryService,
  TelemetryStore,
} from "@body-os/core/telemetry";
import type { ActivityRecord, DailyTelemetryRecord } from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import { Day, ExternalActivityId, TelemetryCoverage } from "@body-os/domain/telemetry/telemetry";
import type { DailySecondaryMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { TelemetryDatabaseLayer } from "./telemetry.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const dayOne = Day.make("2026-11-10");

const dayTwo = Day.make("2026-11-11");

const dayThree = Day.make("2026-11-12");

const syncedAtFirst = DateTime.makeUnsafe("2026-11-10T07:00:00.000Z");

const syncedAtSecond = DateTime.makeUnsafe("2026-11-10T18:00:00.000Z");

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-alice', 'Alice', 'alice@example.com', true),
           ('user-bob', 'Bob', 'bob@example.com', true)
  `;
});

const TelemetryOnPostgres = TelemetryDatabaseLayer.pipe(
  Layer.provideMerge(Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer))),
);

const sampleDailyRecord = (
  userId: UserId,
  day: Day,
  overrides: {
    readonly restingHeartRate?: number | null;
    readonly steps?: number | null;
    readonly syncedAt?: DateTime.Utc;
    readonly payloadHash?: string | null;
    readonly secondaryMetrics?: Partial<DailySecondaryMetrics>;
  } = {},
): DailyTelemetryRecord => ({
  userId,
  day,
  sourceProvider: "garmin",
  syncedAt: overrides.syncedAt ?? syncedAtFirst,
  payloadHash: overrides.payloadHash ?? `hash-${userId}-${day}`,
  coreMetrics: {
    hrvAverage: 66.5,
    hrvSamples: [
      { recordedAt: DateTime.makeUnsafe("2026-11-10T01:00:00.000Z"), value: 62 },
      { recordedAt: DateTime.makeUnsafe("2026-11-10T03:00:00.000Z"), value: 71 },
    ],
    restingHeartRate: overrides.restingHeartRate !== undefined ? overrides.restingHeartRate : 47,
    firstHalfNightHeartRate: 50.5,
    allDayStress: 26,
    nightStress: 13,
    firstHalfNightStress: 15.5,
    sleepDurationSeconds: 27900,
    sleepOnsetAt: DateTime.makeUnsafe("2026-11-09T22:50:00.000Z"),
    wakeAt: DateTime.makeUnsafe("2026-11-10T06:35:00.000Z"),
    skinTemperatureDeviationCelsius: -0.15,
    respirationRate: 13.8,
    steps: overrides.steps !== undefined ? overrides.steps : 9850,
    trainingLoad: 142.5,
  },
  secondaryMetrics: {
    deepSleepSeconds: 5100,
    lightSleepSeconds: 15900,
    remSleepSeconds: 6900,
    awakeSleepSeconds: 720,
    bodyBatteryHigh: 96,
    bodyBatteryLow: 29,
    bodyBatteryCharged: 69,
    bodyBatteryDrained: 64,
    sleepScore: 88,
    activeKilocalories: 620,
    moderateIntensityMinutes: 40,
    vigorousIntensityMinutes: 25,
    highStressSeconds: 2400,
    sleepAwakeCount: 2,
    ...overrides.secondaryMetrics,
  },
});

const sampleActivityRecord = (
  userId: UserId,
  day: Day,
  externalId: string,
  overrides: {
    readonly trainingLoad?: number | null;
    readonly calories?: number | null;
    readonly hrZone1Seconds?: number | null;
    readonly hrZone2Seconds?: number | null;
    readonly hrZone3Seconds?: number | null;
    readonly hrZone4Seconds?: number | null;
    readonly hrZone5Seconds?: number | null;
    readonly elevationGainMeters?: number | null;
    readonly averagePowerWatts?: number | null;
    readonly rawFitObjectKey?: string | null;
    readonly syncedAt?: DateTime.Utc;
  } = {},
): ActivityRecord => ({
  userId,
  provider: "garmin",
  externalActivityId: ExternalActivityId.make(externalId),
  day,
  activityType: "strength_training",
  name: "Upper Push",
  startedAt: DateTime.makeUnsafe(`${day}T08:00:00.000Z`),
  endedAt: DateTime.makeUnsafe(`${day}T09:05:00.000Z`),
  durationSeconds: 3900,
  distanceMeters: null,
  averageHeartRate: 118,
  maxHeartRate: 156,
  trainingLoad: overrides.trainingLoad !== undefined ? overrides.trainingLoad : 84,
  aerobicTrainingEffect: 2.2,
  anaerobicTrainingEffect: 1.4,
  calories: overrides.calories !== undefined ? overrides.calories : 480.5,
  hrZone1Seconds: overrides.hrZone1Seconds !== undefined ? overrides.hrZone1Seconds : 300,
  hrZone2Seconds: overrides.hrZone2Seconds !== undefined ? overrides.hrZone2Seconds : 900,
  hrZone3Seconds: overrides.hrZone3Seconds !== undefined ? overrides.hrZone3Seconds : 1500,
  hrZone4Seconds: overrides.hrZone4Seconds !== undefined ? overrides.hrZone4Seconds : 900,
  hrZone5Seconds: overrides.hrZone5Seconds !== undefined ? overrides.hrZone5Seconds : 300,
  elevationGainMeters:
    overrides.elevationGainMeters !== undefined ? overrides.elevationGainMeters : 125.5,
  averagePowerWatts: overrides.averagePowerWatts !== undefined ? overrides.averagePowerWatts : 285,
  rawFitObjectKey: overrides.rawFitObjectKey !== undefined ? overrides.rawFitObjectKey : null,
  syncedAt: overrides.syncedAt ?? syncedAtFirst,
});

describe("TelemetryRepository and ProviderConnectionRepository on Postgres", () => {
  layer(TelemetryOnPostgres)((it) => {
    it.effect("upserts daily telemetry idempotently without duplicating rows", () =>
      Effect.gen(function* () {
        const store = yield* TelemetryStore;

        const [first] = yield* store.upsertDailyTelemetry([
          sampleDailyRecord(alice, dayOne, {
            restingHeartRate: 48,
            steps: 5200,
            syncedAt: syncedAtFirst,
            payloadHash: "hash-v1",
            secondaryMetrics: {
              activeKilocalories: 510,
              moderateIntensityMinutes: 30,
              vigorousIntensityMinutes: 15,
              highStressSeconds: 1800,
              sleepAwakeCount: 1,
            },
          }),
        ]);

        const [second] = yield* store.upsertDailyTelemetry([
          sampleDailyRecord(alice, dayOne, {
            restingHeartRate: 46,
            steps: 11400,
            syncedAt: syncedAtSecond,
            payloadHash: "hash-v2",
            secondaryMetrics: {
              activeKilocalories: 780,
              moderateIntensityMinutes: 55,
              vigorousIntensityMinutes: 35,
              highStressSeconds: 4200,
              sleepAwakeCount: 4,
            },
          }),
        ]);

        assert.isDefined(first);
        assert.isDefined(second);
        assert.strictEqual(first.secondaryMetrics.activeKilocalories, 510);
        assert.strictEqual(first.secondaryMetrics.moderateIntensityMinutes, 30);
        assert.strictEqual(first.secondaryMetrics.vigorousIntensityMinutes, 15);
        assert.strictEqual(first.secondaryMetrics.highStressSeconds, 1800);
        assert.strictEqual(first.secondaryMetrics.sleepAwakeCount, 1);
        assert.strictEqual(second.id, first.id);
        assert.strictEqual(second.coreMetrics.restingHeartRate, 46);
        assert.strictEqual(second.coreMetrics.steps, 11400);
        assert.strictEqual(second.coreMetrics.hrvSamples.length, 2);
        assert.strictEqual(second.secondaryMetrics.sleepScore, 88);
        assert.strictEqual(second.secondaryMetrics.activeKilocalories, 780);
        assert.strictEqual(second.secondaryMetrics.moderateIntensityMinutes, 55);
        assert.strictEqual(second.secondaryMetrics.vigorousIntensityMinutes, 35);
        assert.strictEqual(second.secondaryMetrics.highStressSeconds, 4200);
        assert.strictEqual(second.secondaryMetrics.sleepAwakeCount, 4);
        assert.strictEqual(second.payloadHash, "hash-v2");

        const listed = yield* store.listDailyTelemetry(alice, { from: dayOne, to: dayOne });

        assert.strictEqual(listed.length, 1);
        assert.strictEqual(listed[0]?.secondaryMetrics.activeKilocalories, 780);
        assert.strictEqual(listed[0]?.secondaryMetrics.moderateIntensityMinutes, 55);
        assert.strictEqual(listed[0]?.secondaryMetrics.vigorousIntensityMinutes, 35);
        assert.strictEqual(listed[0]?.secondaryMetrics.highStressSeconds, 4200);
        assert.strictEqual(listed[0]?.secondaryMetrics.sleepAwakeCount, 4);

        const [cleared] = yield* store.upsertDailyTelemetry([
          sampleDailyRecord(alice, dayOne, {
            syncedAt: syncedAtSecond,
            payloadHash: "hash-v3",
            secondaryMetrics: {
              activeKilocalories: null,
              moderateIntensityMinutes: null,
              vigorousIntensityMinutes: null,
              highStressSeconds: null,
              sleepAwakeCount: null,
            },
          }),
        ]);

        assert.isDefined(cleared);
        assert.isNull(cleared.secondaryMetrics.activeKilocalories);
        assert.isNull(cleared.secondaryMetrics.moderateIntensityMinutes);
        assert.isNull(cleared.secondaryMetrics.vigorousIntensityMinutes);
        assert.isNull(cleared.secondaryMetrics.highStressSeconds);
        assert.isNull(cleared.secondaryMetrics.sleepAwakeCount);
      }),
    );

    it.effect("upserts activities idempotently and preserves existing rawFitObjectKey", () =>
      Effect.gen(function* () {
        const store = yield* TelemetryStore;

        const [first] = yield* store.upsertActivities([
          sampleActivityRecord(alice, dayOne, "ext-101", {
            trainingLoad: 75,
            calories: 410.5,
            hrZone1Seconds: 120,
            hrZone2Seconds: 480,
            hrZone3Seconds: 900,
            hrZone4Seconds: 360,
            hrZone5Seconds: 60,
            elevationGainMeters: 95.5,
            averagePowerWatts: 255,
            rawFitObjectKey: "fit/alice/ext-101.fit",
            syncedAt: syncedAtFirst,
          }),
        ]);

        const [second] = yield* store.upsertActivities([
          sampleActivityRecord(alice, dayOne, "ext-101", {
            trainingLoad: 92,
            calories: 640.25,
            hrZone1Seconds: 180.5,
            hrZone2Seconds: 620.5,
            hrZone3Seconds: 1100,
            hrZone4Seconds: 540,
            hrZone5Seconds: 120,
            elevationGainMeters: 184.2,
            averagePowerWatts: 302.5,
            rawFitObjectKey: null,
            syncedAt: syncedAtSecond,
          }),
        ]);

        assert.isDefined(first);
        assert.isDefined(second);
        assert.strictEqual(first.calories, 410.5);
        assert.strictEqual(first.hrZone1Seconds, 120);
        assert.strictEqual(first.hrZone2Seconds, 480);
        assert.strictEqual(first.hrZone3Seconds, 900);
        assert.strictEqual(first.hrZone4Seconds, 360);
        assert.strictEqual(first.hrZone5Seconds, 60);
        assert.strictEqual(first.elevationGainMeters, 95.5);
        assert.strictEqual(first.averagePowerWatts, 255);
        assert.strictEqual(second.id, first.id);
        assert.strictEqual(second.trainingLoad, 92);
        assert.strictEqual(second.calories, 640.25);
        assert.strictEqual(second.hrZone1Seconds, 180.5);
        assert.strictEqual(second.hrZone2Seconds, 620.5);
        assert.strictEqual(second.hrZone3Seconds, 1100);
        assert.strictEqual(second.hrZone4Seconds, 540);
        assert.strictEqual(second.hrZone5Seconds, 120);
        assert.strictEqual(second.elevationGainMeters, 184.2);
        assert.strictEqual(second.averagePowerWatts, 302.5);
        assert.strictEqual(second.rawFitObjectKey, "fit/alice/ext-101.fit");

        const listed = yield* store.listActivities(alice, { from: dayOne, to: dayOne });

        assert.strictEqual(listed.length, 1);
        assert.strictEqual(listed[0]?.calories, 640.25);
        assert.strictEqual(listed[0]?.hrZone1Seconds, 180.5);
        assert.strictEqual(listed[0]?.hrZone2Seconds, 620.5);
        assert.strictEqual(listed[0]?.hrZone3Seconds, 1100);
        assert.strictEqual(listed[0]?.hrZone4Seconds, 540);
        assert.strictEqual(listed[0]?.hrZone5Seconds, 120);
        assert.strictEqual(listed[0]?.elevationGainMeters, 184.2);
        assert.strictEqual(listed[0]?.averagePowerWatts, 302.5);

        const [cleared] = yield* store.upsertActivities([
          sampleActivityRecord(alice, dayOne, "ext-101", {
            calories: null,
            hrZone1Seconds: null,
            hrZone2Seconds: null,
            hrZone3Seconds: null,
            hrZone4Seconds: null,
            hrZone5Seconds: null,
            elevationGainMeters: null,
            averagePowerWatts: null,
            syncedAt: syncedAtSecond,
          }),
        ]);

        assert.isDefined(cleared);
        assert.isNull(cleared.calories);
        assert.isNull(cleared.hrZone1Seconds);
        assert.isNull(cleared.hrZone2Seconds);
        assert.isNull(cleared.hrZone3Seconds);
        assert.isNull(cleared.hrZone4Seconds);
        assert.isNull(cleared.hrZone5Seconds);
        assert.isNull(cleared.elevationGainMeters);
        assert.isNull(cleared.averagePowerWatts);
      }),
    );

    it.effect("queries date ranges inclusively and isolates users", () =>
      Effect.gen(function* () {
        const store = yield* TelemetryStore;

        yield* store.upsertDailyTelemetry([
          sampleDailyRecord(alice, dayTwo, { steps: 8000 }),
          sampleDailyRecord(alice, dayThree, { steps: 12000 }),
          sampleDailyRecord(bob, dayTwo, { steps: 3000 }),
        ]);

        yield* store.upsertActivities([
          sampleActivityRecord(alice, dayTwo, "ext-alice-2"),
          sampleActivityRecord(alice, dayThree, "ext-alice-3"),
          sampleActivityRecord(bob, dayTwo, "ext-bob-2"),
        ]);

        const aliceRange = yield* store.listDailyTelemetry(alice, { from: dayTwo, to: dayThree });
        const bobRange = yield* store.listDailyTelemetry(bob, { from: dayOne, to: dayThree });
        const aliceDayTwo = yield* store.findDailyTelemetryByDay(alice, dayTwo);
        const bobDayThree = yield* store.findDailyTelemetryByDay(bob, dayThree);

        assert.deepStrictEqual(
          aliceRange.map((row) => row.day),
          [dayTwo, dayThree],
        );
        assert.deepStrictEqual(
          bobRange.map((row) => row.day),
          [dayTwo],
        );
        assert.isTrue(Option.isSome(aliceDayTwo));
        assert.isTrue(Option.isNone(bobDayThree));

        const aliceActivities = yield* store.listActivities(alice, { from: dayTwo, to: dayThree });
        const bobActivities = yield* store.listActivities(bob, { from: dayOne, to: dayThree });

        assert.deepStrictEqual(
          aliceActivities.map((row) => row.externalActivityId),
          ["ext-alice-2", "ext-alice-3"],
        );
        assert.deepStrictEqual(
          bobActivities.map((row) => row.externalActivityId),
          ["ext-bob-2"],
        );
      }),
    );

    it.effect("persists, updates, isolates, and removes encrypted provider connections", () =>
      Effect.gen(function* () {
        const connections = yield* ProviderConnectionStore;
        const connectedAt = DateTime.makeUnsafe("2026-11-01T10:00:00.000Z");
        const rotatedAt = DateTime.makeUnsafe("2026-11-10T10:00:00.000Z");
        const expiresAt = DateTime.makeUnsafe("2026-11-10T11:00:00.000Z");

        const inserted = yield* connections.upsert({
          userId: alice,
          provider: "garmin",
          encryptedCredentials: "ciphertext-v1",
          encryptionIv: "iv-v1",
          keyVersion: 1,
          status: "active",
          expiresAt,
          now: connectedAt,
        });

        const updated = yield* connections.upsert({
          userId: alice,
          provider: "garmin",
          encryptedCredentials: "ciphertext-v2",
          encryptionIv: "iv-v2",
          keyVersion: 1,
          status: "active",
          expiresAt,
          now: rotatedAt,
        });

        assert.strictEqual(updated.id, inserted.id);
        assert.strictEqual(updated.encryptedCredentials, "ciphertext-v2");
        assert.strictEqual(updated.encryptionIv, "iv-v2");
        assert.isTrue(DateTime.Equivalence(updated.connectedAt, connectedAt));
        assert.isTrue(DateTime.Equivalence(updated.updatedAt, rotatedAt));

        yield* connections.markLastSynced(alice, "garmin", syncedAtSecond);
        yield* connections.updateStatus(alice, "garmin", "expired", syncedAtSecond);

        const loadedAlice = yield* connections.findByUserAndProvider(alice, "garmin");
        const loadedBob = yield* connections.findByUserAndProvider(bob, "garmin");

        assert.isTrue(Option.isSome(loadedAlice));
        assert.isTrue(Option.isNone(loadedBob));

        if (Option.isSome(loadedAlice)) {
          assert.strictEqual(loadedAlice.value.status, "expired");
          assert.isNotNull(loadedAlice.value.lastSyncedAt);
          assert.isTrue(DateTime.Equivalence(loadedAlice.value.lastSyncedAt, syncedAtSecond));
        }

        const removedBob = yield* connections.remove(bob, "garmin");
        const removedAlice = yield* connections.remove(alice, "garmin");

        assert.isFalse(removedBob);
        assert.isTrue(removedAlice);
        assert.isTrue(Option.isNone(yield* connections.findByUserAndProvider(alice, "garmin")));
      }),
    );

    it.effect("reports the stored coverage and lists only active connections", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const store = yield* TelemetryStore;
        const connections = yield* ProviderConnectionStore;
        const carol = UserId.make("user-carol");
        const dave = UserId.make("user-dave");

        yield* sql`
          insert into "users" ("id", "name", "email", "emailVerified")
          values ('user-carol', 'Carol', 'carol@example.com', true),
                 ('user-dave', 'Dave', 'dave@example.com', true)
        `;

        const empty = yield* store.findCoverage(carol);

        yield* store.upsertDailyTelemetry([
          sampleDailyRecord(carol, dayOne),
          sampleDailyRecord(carol, dayThree),
        ]);
        yield* store.upsertActivities([sampleActivityRecord(carol, dayOne, "carol-1")]);

        const covered = yield* store.findCoverage(carol);

        for (const [userId, status] of [
          [carol, "active"],
          [dave, "expired"],
        ] as const) {
          yield* connections.upsert({
            userId,
            provider: "garmin",
            encryptedCredentials: "ciphertext",
            encryptionIv: "iv",
            keyVersion: 1,
            status,
            expiresAt: null,
            now: syncedAtFirst,
          });
        }

        const active = yield* connections.listActive("garmin");

        assert.deepStrictEqual(
          empty,
          new TelemetryCoverage({ firstDay: null, lastDay: null, dayCount: 0, activityCount: 0 }),
        );
        assert.deepStrictEqual(
          covered,
          new TelemetryCoverage({
            firstDay: dayOne,
            lastDay: dayThree,
            dayCount: 2,
            activityCount: 1,
          }),
        );
        assert.deepStrictEqual(
          active.map((connection) => connection.userId),
          [carol],
        );
      }),
    );

    it.effect("runs TelemetryService end-to-end against Postgres idempotently", () =>
      Effect.gen(function* () {
        const connections = yield* ProviderConnectionStore;

        yield* connections.upsert({
          userId: bob,
          provider: "garmin",
          encryptedCredentials: "bob-cipher",
          encryptionIv: "bob-iv",
          keyVersion: 1,
          status: "active",
          expiresAt: DateTime.makeUnsafe("2026-12-01T00:00:00.000Z"),
          now: syncedAtFirst,
        });

        const MockProvider = Layer.mock(TelemetryProvider, {
          kind: "garmin",
          readRange: () =>
            Effect.succeed({
              days: [
                {
                  day: dayOne,
                  payloadHash: "service-hash-1",
                  coreMetrics: sampleDailyRecord(bob, dayOne).coreMetrics,
                  secondaryMetrics: sampleDailyRecord(bob, dayOne).secondaryMetrics,
                },
              ],
              activities: [
                {
                  externalActivityId: ExternalActivityId.make("service-act-1"),
                  day: dayOne,
                  activityType: "running",
                  name: "Tempo Run",
                  startedAt: DateTime.makeUnsafe("2026-11-10T06:00:00.000Z"),
                  endedAt: DateTime.makeUnsafe("2026-11-10T06:40:00.000Z"),
                  durationSeconds: 2400,
                  distanceMeters: 7500,
                  averageHeartRate: 158,
                  maxHeartRate: 174,
                  trainingLoad: 112,
                  aerobicTrainingEffect: 3.4,
                  anaerobicTrainingEffect: 1.1,
                  calories: 590,
                  hrZone1Seconds: 120,
                  hrZone2Seconds: 480,
                  hrZone3Seconds: 840,
                  hrZone4Seconds: 720,
                  hrZone5Seconds: 240,
                  elevationGainMeters: 110,
                  averagePowerWatts: 295,
                  rawFitObjectKey: null,
                },
              ],
            }),
        });

        const service = yield* TelemetryService.make.pipe(Effect.provide(MockProvider));

        const firstRun = yield* service.sync(bob, { from: dayOne, to: dayOne });
        const secondRun = yield* service.sync(bob, { from: dayOne, to: dayOne });

        assert.strictEqual(firstRun.syncedDays, 1);
        assert.strictEqual(secondRun.syncedDays, 1);
        assert.strictEqual(secondRun.syncedActivities, 1);

        const storedDays = yield* service.listDailyTelemetry(bob, { from: dayOne, to: dayOne });
        const storedActivities = yield* service.listActivities(bob, { from: dayOne, to: dayOne });

        assert.strictEqual(storedDays.length, 1);
        assert.strictEqual(storedDays[0]?.secondaryMetrics.activeKilocalories, 620);
        assert.strictEqual(storedDays[0]?.secondaryMetrics.moderateIntensityMinutes, 40);
        assert.strictEqual(storedDays[0]?.secondaryMetrics.vigorousIntensityMinutes, 25);
        assert.strictEqual(storedDays[0]?.secondaryMetrics.highStressSeconds, 2400);
        assert.strictEqual(storedDays[0]?.secondaryMetrics.sleepAwakeCount, 2);
        assert.strictEqual(storedActivities.length, 1);
        assert.strictEqual(storedActivities[0]?.calories, 590);
        assert.strictEqual(storedActivities[0]?.hrZone1Seconds, 120);
        assert.strictEqual(storedActivities[0]?.hrZone2Seconds, 480);
        assert.strictEqual(storedActivities[0]?.hrZone3Seconds, 840);
        assert.strictEqual(storedActivities[0]?.hrZone4Seconds, 720);
        assert.strictEqual(storedActivities[0]?.hrZone5Seconds, 240);
        assert.strictEqual(storedActivities[0]?.elevationGainMeters, 110);
        assert.strictEqual(storedActivities[0]?.averagePowerWatts, 295);
      }),
    );
  });
});
