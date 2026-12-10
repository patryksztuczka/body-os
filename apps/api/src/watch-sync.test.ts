import { TelemetryService } from "@body-os/core/telemetry";
import { TrainingService } from "@body-os/core/training";
import type { WatchPullRequest } from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { WorkoutSyncAuthError } from "@body-os/domain/training/training.errors";
import { WatchPullSummary } from "@body-os/domain/training/watch-sync";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { runScheduledSync } from "./watch-sync.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const carol = UserId.make("user-carol");

const scheduledRange: DayRange = { from: Day.make("2026-12-08"), to: Day.make("2026-12-10") };

describe("runScheduledSync", () => {
  it.effect("pulls Workout Drafts for every User with Activities, past one that fails", () => {
    const synced: Array<DayRange> = [];
    const pulls: Array<readonly [UserId, WatchPullRequest]> = [];

    const TelemetryFake = Layer.mock(TelemetryService)({
      syncActiveConnections: (range) =>
        Effect.sync(() => {
          synced.push(range);

          return {
            connections: 4,
            synced: 3,
            failed: 1,
            usersWithActivities: [alice, bob, carol],
          };
        }),
    });

    const TrainingFake = Layer.mock(TrainingService)({
      syncTrainingFromWatch: (userId, request) =>
        Effect.suspend(() => {
          pulls.push([userId, request]);

          if (userId === alice) {
            return Effect.fail(new WorkoutSyncAuthError({ reason: "refused" }));
          }

          return userId === bob
            ? Effect.die("unexpected")
            : Effect.succeed(
                new WatchPullSummary({ ...scheduledRange, drafts: [], skippedActivities: 0 }),
              );
        }),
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
    }).pipe(Effect.provide(Layer.mergeAll(TelemetryFake, TrainingFake)));
  });
});
