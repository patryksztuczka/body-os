import {
  ProviderConnectionStore,
  TelemetryProvider,
  TelemetryService,
  TelemetryStore,
} from "@body-os/core/telemetry";
import type { ActivityRecord, DailyTelemetryRecord } from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import { Day, ExternalActivityId, TelemetryCoverage } from "@body-os/domain/telemetry/telemetry";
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
  },
});

const sampleActivityRecord = (
  userId: UserId,
  day: Day,
  externalId: string,
  overrides: {
    readonly trainingLoad?: number | null;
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
          }),
        ]);

        const [second] = yield* store.upsertDailyTelemetry([
          sampleDailyRecord(alice, dayOne, {
            restingHeartRate: 46,
            steps: 11400,
            syncedAt: syncedAtSecond,
            payloadHash: "hash-v2",
          }),
        ]);

        assert.isDefined(first);
        assert.isDefined(second);
        assert.strictEqual(second.id, first.id);
        assert.strictEqual(second.coreMetrics.restingHeartRate, 46);
        assert.strictEqual(second.coreMetrics.steps, 11400);
        assert.strictEqual(second.coreMetrics.hrvSamples.length, 2);
        assert.strictEqual(second.secondaryMetrics.sleepScore, 88);
        assert.strictEqual(second.payloadHash, "hash-v2");

        const listed = yield* store.listDailyTelemetry(alice, { from: dayOne, to: dayOne });

        assert.strictEqual(listed.length, 1);
      }),
    );

    it.effect("upserts activities idempotently and preserves existing rawFitObjectKey", () =>
      Effect.gen(function* () {
        const store = yield* TelemetryStore;

        const [first] = yield* store.upsertActivities([
          sampleActivityRecord(alice, dayOne, "ext-101", {
            trainingLoad: 75,
            rawFitObjectKey: "fit/alice/ext-101.fit",
            syncedAt: syncedAtFirst,
          }),
        ]);

        const [second] = yield* store.upsertActivities([
          sampleActivityRecord(alice, dayOne, "ext-101", {
            trainingLoad: 92,
            rawFitObjectKey: null,
            syncedAt: syncedAtSecond,
          }),
        ]);

        assert.isDefined(first);
        assert.isDefined(second);
        assert.strictEqual(second.id, first.id);
        assert.strictEqual(second.trainingLoad, 92);
        assert.strictEqual(second.rawFitObjectKey, "fit/alice/ext-101.fit");

        const listed = yield* store.listActivities(alice, { from: dayOne, to: dayOne });

        assert.strictEqual(listed.length, 1);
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
        assert.strictEqual(storedActivities.length, 1);
      }),
    );
  });
});
