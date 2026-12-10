import { TelemetryService } from "@body-os/core/telemetry";
import type {
  SyncNowRequest,
  TelemetryServiceApi,
  TelemetryServiceError,
} from "@body-os/core/telemetry";
import { TrainingService } from "@body-os/core/training";
import type { WatchPullRequest } from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { Day, SyncSummary } from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
  TelemetryProviderRateLimitedError,
  TelemetryProviderUnavailableError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { WorkoutSyncAuthError } from "@body-os/domain/training/training.errors";
import { WatchPullSummary } from "@body-os/domain/training/watch-sync";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { pullFreshWorkoutDrafts, runScheduledSync } from "./watch-sync.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const carol = UserId.make("user-carol");

const dave = UserId.make("user-dave");

const scheduledRange: DayRange = { from: Day.make("2026-12-08"), to: Day.make("2026-12-10") };

const emptyPull = new WatchPullSummary({ ...scheduledRange, drafts: [], skippedActivities: 0 });

describe("runScheduledSync", () => {
  it.effect("pulls Workout Drafts where Activities came, then sends every User's plan", () => {
    const synced: Array<DayRange> = [];
    const pulls: Array<readonly [UserId, WatchPullRequest]> = [];
    const steps: Array<string> = [];

    const TelemetryFake = Layer.mock(TelemetryService)({
      syncActiveConnections: (range) =>
        Effect.sync(() => {
          synced.push(range);

          return {
            connections: 5,
            synced: 4,
            failed: 1,
            syncedUsers: [
              { userId: alice, syncedActivities: 1 },
              { userId: bob, syncedActivities: 1 },
              { userId: carol, syncedActivities: 2 },
              { userId: dave, syncedActivities: 0 },
            ],
          };
        }),
    });

    const TrainingFake = Layer.mock(TrainingService)({
      syncTrainingFromWatch: (userId, request) =>
        Effect.suspend(() => {
          pulls.push([userId, request]);
          steps.push(`pull ${userId}`);

          if (userId === alice) {
            return Effect.fail(new WorkoutSyncAuthError({ reason: "refused" }));
          }

          return userId === bob ? Effect.die("unexpected") : Effect.succeed(emptyPull);
        }),
      autoPushToWatch: (userId) => Effect.sync(() => void steps.push(`push ${userId}`)),
    });

    return Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.makeUnsafe("2026-12-10T12:00:00.000Z").epochMilliseconds);
      yield* runScheduledSync;

      const request = { day: scheduledRange.to, days: 3 };

      assert.deepStrictEqual(synced, [scheduledRange]);
      assert.deepStrictEqual(pulls, [
        [alice, request],
        [bob, request],
        [carol, request],
      ]);
      assert.deepStrictEqual(steps, [
        "pull user-alice",
        "push user-alice",
        "pull user-bob",
        "push user-bob",
        "pull user-carol",
        "push user-carol",
        "push user-dave",
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(TelemetryFake, TrainingFake)));
  });
});

describe("pullFreshWorkoutDrafts", () => {
  const pullWith = (syncNow: TelemetryServiceApi["syncNow"], request: WatchPullRequest = {}) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(DateTime.makeUnsafe("2026-12-10T12:00:00.000Z").epochMilliseconds);

      return yield* pullFreshWorkoutDrafts(alice, request);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.mock(TelemetryService)({ syncNow }),
          Layer.mock(TrainingService)({
            syncTrainingFromWatch: () => Effect.succeed(emptyPull),
          }),
        ),
      ),
    );

  it.effect("syncs the Days it looks at first", () =>
    Effect.gen(function* () {
      const ranges: Array<SyncNowRequest> = [];

      const syncNow: TelemetryServiceApi["syncNow"] = (_userId, range) =>
        Effect.gen(function* () {
          ranges.push(range);

          return new SyncSummary({
            provider: "garmin",
            range: scheduledRange,
            syncedDays: 1,
            syncedActivities: 1,
            syncedAt: yield* DateTime.now,
          });
        });

      yield* pullWith(syncNow);
      yield* pullWith(syncNow, { day: Day.make("2026-12-05"), days: 2 });

      assert.deepStrictEqual(ranges, [
        { from: Day.make("2026-12-04"), to: Day.make("2026-12-10") },
        { from: Day.make("2026-12-04"), to: Day.make("2026-12-05") },
      ]);
    }),
  );

  it.effect("says why the watch could not be read instead of finding nothing new", () =>
    Effect.gen(function* () {
      const provider = "garmin" as const;

      const tagOf = (error: TelemetryServiceError) =>
        pullWith(() => Effect.fail(error)).pipe(
          Effect.flip,
          Effect.map(({ _tag }) => _tag),
        );

      assert.deepStrictEqual(
        yield* Effect.all([
          tagOf(new TelemetryProviderConnectionNotFoundError({ userId: alice, provider })),
          tagOf(new TelemetryProviderAuthError({ provider, reason: "HTTP 401" })),
          tagOf(new TelemetryProviderRateLimitedError({ provider, retryAfterSeconds: null })),
          tagOf(
            new TelemetryProviderUnavailableError({ provider, operation: "read", reason: "503" }),
          ),
        ]),
        [
          "WorkoutSyncAuthError",
          "WorkoutSyncAuthError",
          "WorkoutSyncUnavailableError",
          "WorkoutSyncUnavailableError",
        ],
      );
    }),
  );
});
