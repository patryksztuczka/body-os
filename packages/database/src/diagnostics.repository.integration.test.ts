import { BodyService } from "@body-os/core/body";
import { CheckInStore, CheckInsService } from "@body-os/core/context";
import {
  AdherenceService,
  DiagnosticsService,
  DiagnosticsStore,
  shiftDay,
} from "@body-os/core/diagnostics";
import { FoodDaysService, NutritionGoalsService } from "@body-os/core/nutrition";
import { TelemetryStore } from "@body-os/core/telemetry";
import type { DailyTelemetryRecord } from "@body-os/core/telemetry";
import { TrainingService, WorkoutSyncProvider } from "@body-os/core/training";
import { Tag } from "@body-os/domain/context/check-in";
import { DIAGNOSTIC_RULE_IDS } from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import type { DailyCoreMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { BodyRepository } from "./body.repository.ts";
import { CheckInRepository } from "./check-in.repository.ts";
import { DayClosureRepository } from "./day-closure.repository.ts";
import { DiagnosticsRepository } from "./diagnostics.repository.ts";
import { ExperimentRepository } from "./experiment.repository.ts";
import { FoodEntryRepository } from "./food-entry.repository.ts";
import { NutritionGoalRepository } from "./nutrition-goal.repository.ts";
import { TelemetryDatabaseLayer } from "./telemetry.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { TrainingRepository } from "./training.repository.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const targetDay = Day.make("2026-12-06");

const syncedAt = DateTime.makeUnsafe("2026-12-06T02:30:00.000Z");

const seedUsers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    insert into "users" ("id", "name", "email", "emailVerified")
    values ('user-alice', 'Alice', 'alice@example.com', true),
           ('user-bob', 'Bob', 'bob@example.com', true)
  `;
});

const BasePgLayer = Layer.effectDiscard(seedUsers).pipe(Layer.provideMerge(PgTestLayer));

const StoresLayer = Layer.mergeAll(
  DiagnosticsRepository.layer,
  ExperimentRepository.layer,
  TelemetryDatabaseLayer,
  CheckInRepository.layer,
  BodyRepository.layer,
  TrainingRepository.layer,
  FoodEntryRepository.layer,
  DayClosureRepository.layer,
  NutritionGoalRepository.layer,
).pipe(Layer.provideMerge(BasePgLayer));

const ServicesLayer = Layer.mergeAll(
  CheckInsService.layer,
  BodyService.layer,
  TrainingService.layer.pipe(Layer.provide(WorkoutSyncProvider.layerNotConfigured)),
  FoodDaysService.layer.pipe(Layer.provide(NutritionGoalsService.layer)),
).pipe(Layer.provideMerge(StoresLayer));

const DiagnosticsOnPostgres = DiagnosticsService.layer.pipe(
  Layer.provide(AdherenceService.layer),
  Layer.provideMerge(ServicesLayer),
);

const sampleTelemetryRecord = (
  userId: UserId,
  day: Day,
  coreOverrides: Partial<DailyCoreMetrics> = {},
): DailyTelemetryRecord => ({
  userId,
  day,
  sourceProvider: "garmin",
  syncedAt,
  payloadHash: `hash-${userId}-${day}`,
  coreMetrics: {
    hrvAverage: 66,
    hrvSamples: [],
    restingHeartRate: 50,
    firstHalfNightHeartRate: 53,
    allDayStress: 24,
    nightStress: 14,
    firstHalfNightStress: 16,
    sleepDurationSeconds: 27000,
    sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T23:00:00.000Z`),
    wakeAt: DateTime.makeUnsafe(`${day}T06:30:00.000Z`),
    skinTemperatureDeviationCelsius: 0,
    respirationRate: 14,
    steps: 9200,
    trainingLoad: 55,
    ...coreOverrides,
  },
  secondaryMetrics: {
    deepSleepSeconds: 5000,
    lightSleepSeconds: 15000,
    remSleepSeconds: 6000,
    awakeSleepSeconds: 1000,
    bodyBatteryHigh: 94,
    bodyBatteryLow: 30,
    bodyBatteryCharged: 68,
    bodyBatteryDrained: 64,
    sleepScore: 86,
    activeKilocalories: 580,
    moderateIntensityMinutes: 35,
    vigorousIntensityMinutes: 20,
    highStressSeconds: 1800,
    sleepAwakeCount: 2,
  },
});

describe("DiagnosticsRepository and DiagnosticsService on Postgres", () => {
  layer(DiagnosticsOnPostgres)((it) => {
    it.effect(
      "computes and persists 60-day baselines and daily assessments end-to-end idempotently",
      () =>
        Effect.gen(function* () {
          const telemetryStore = yield* TelemetryStore;
          const checkInStore = yield* CheckInStore;
          const diagnosticsService = yield* DiagnosticsService;
          const diagnosticsStore = yield* DiagnosticsStore;

          const records: Array<DailyTelemetryRecord> = [];

          for (let offset = 10; offset >= 1; offset -= 1) {
            const day = shiftDay(targetDay, -offset);
            const jitter = offset % 2 === 0 ? 1 : -1;

            records.push(
              sampleTelemetryRecord(alice, day, {
                restingHeartRate: 50 + jitter * 0.5,
                firstHalfNightHeartRate: 53 + jitter * 0.5,
                nightStress: 14 + jitter,
                skinTemperatureDeviationCelsius: jitter * 0.05,
                respirationRate: 14 + jitter * 0.2,
              }),
            );
          }

          records.push(
            sampleTelemetryRecord(alice, targetDay, {
              restingHeartRate: 57,
              firstHalfNightHeartRate: 62,
              nightStress: 29,
              skinTemperatureDeviationCelsius: 0.7,
              respirationRate: 15.8,
            }),
          );

          yield* telemetryStore.upsertDailyTelemetry(records);

          yield* checkInStore.save({
            userId: alice,
            day: shiftDay(targetDay, -1),
            tags: [Tag.make("późna kolacja"), Tag.make("alkohol")],
            energy: null,
            soreness: null,
            note: null,
            loggedAt: syncedAt,
          });

          const first = yield* diagnosticsService.recomputeDay(alice, targetDay);
          const second = yield* diagnosticsService.recomputeDay(alice, targetDay);

          assert.strictEqual(first.baselines.length, 12);
          assert.strictEqual(second.assessment.id, first.assessment.id);
          assert.strictEqual(second.assessment.overallSeverity, "alert");
          assert.strictEqual(
            second.assessment.findings[0]?.ruleId,
            DIAGNOSTIC_RULE_IDS.healthEarlyInfection,
          );

          const blockage = second.assessment.findings.find(
            (finding) => finding.ruleId === DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage,
          );

          assert.isDefined(blockage);
          assert.deepStrictEqual<ReadonlyArray<string>>(blockage.relatedTags, [
            "późna kolacja",
            "alkohol",
          ]);

          const loaded = yield* diagnosticsService.getDailyAssessment(alice, targetDay);
          assert.deepStrictEqual(loaded.id, second.assessment.id);

          const storedBaselines = yield* diagnosticsStore.listBaselinesForDay(alice, targetDay);
          assert.strictEqual(storedBaselines.length, 12);

          const bobAssessment = yield* diagnosticsStore.findDailyAssessment(bob, targetDay);
          assert.isTrue(Option.isNone(bobAssessment));
        }),
    );

    it.effect(
      "lists active users and enforces nightly job idempotency with staleness recovery",
      () =>
        Effect.gen(function* () {
          const diagnosticsStore = yield* DiagnosticsStore;
          const diagnosticsService = yield* DiagnosticsService;

          const active = yield* diagnosticsStore.listActiveUserIds(shiftDay(targetDay, -60));
          assert.deepStrictEqual<ReadonlyArray<string>>(active, ["user-alice"]);

          const firstNightly = yield* diagnosticsService.runNightlyRecompute(targetDay);
          const duplicateNightly = yield* diagnosticsService.runNightlyRecompute(targetDay);

          assert.isFalse(firstNightly.skipped);
          assert.strictEqual(firstNightly.processedUsers, 1);
          assert.strictEqual(firstNightly.failedUsers, 0);
          assert.isTrue(duplicateNightly.skipped);

          const jobKey = "diagnostics-nightly/2026-12-07";
          const t0 = DateTime.makeUnsafe("2026-12-07T03:00:00.000Z");
          const t1 = DateTime.makeUnsafe("2026-12-07T03:10:00.000Z");
          const tStale = DateTime.makeUnsafe("2026-12-07T05:00:00.000Z");

          assert.isTrue(
            yield* diagnosticsStore.claimJobRun(jobKey, t0, DateTime.subtract(t0, { hours: 1 })),
          );
          assert.isFalse(
            yield* diagnosticsStore.claimJobRun(jobKey, t1, DateTime.subtract(t1, { hours: 1 })),
          );
          assert.isTrue(
            yield* diagnosticsStore.claimJobRun(
              jobKey,
              tStale,
              DateTime.subtract(tStale, { hours: 1 }),
            ),
          );

          yield* diagnosticsStore.failJobRun(jobKey, tStale, "temporary failure");

          assert.isTrue(
            yield* diagnosticsStore.claimJobRun(
              jobKey,
              tStale,
              DateTime.subtract(tStale, { hours: 1 }),
            ),
          );
        }),
    );

    it.effect("cascades deletion of diagnostics rows when a user is deleted", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const diagnosticsService = yield* DiagnosticsService;
        const diagnosticsStore = yield* DiagnosticsStore;
        const carol = UserId.make("user-carol");
        const day = Day.make("2026-12-01");

        yield* sql`
          insert into "users" ("id", "name", "email", "emailVerified")
          values ('user-carol', 'Carol', 'carol@example.com', true)
        `;

        yield* diagnosticsService.recomputeDay(carol, day);
        assert.isTrue(Option.isSome(yield* diagnosticsStore.findDailyAssessment(carol, day)));

        yield* sql`delete from "users" where "id" = 'user-carol'`;

        assert.isTrue(Option.isNone(yield* diagnosticsStore.findDailyAssessment(carol, day)));
        assert.deepStrictEqual(yield* diagnosticsStore.listBaselinesForDay(carol, day), []);
      }),
    );
  });
});
