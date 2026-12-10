import { countDays, dayOf, lastDays, TelemetryService } from "@body-os/core/telemetry";
import { DEFAULT_WATCH_PULL_DAYS, TrainingService } from "@body-os/core/training";
import type { WatchPullRequest } from "@body-os/core/training";
import type { UserId } from "@body-os/domain/identity/user";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import {
  WorkoutSyncAuthError,
  WorkoutSyncUnavailableError,
} from "@body-os/domain/training/training.errors";
import { DateTime, Effect } from "effect";

const SCHEDULED_SYNC_DAYS = 3;

const FRESH_ACTIVITIES = "syncActivities";

const syncActivities = (userId: UserId, range: DayRange) =>
  Effect.gen(function* () {
    const telemetry = yield* TelemetryService;

    yield* telemetry.syncNow(userId, range);
  }).pipe(
    Effect.catchTags({
      TelemetryProviderConnectionNotFoundError: () =>
        Effect.fail(new WorkoutSyncAuthError({ reason: "Garmin Connect is not connected" })),
      TelemetryProviderAuthError: ({ reason }) => Effect.fail(new WorkoutSyncAuthError({ reason })),
      TelemetryProviderRateLimitedError: () =>
        Effect.fail(
          new WorkoutSyncUnavailableError({
            operation: FRESH_ACTIVITIES,
            reason: "Garmin Connect is limiting requests; try again later",
          }),
        ),
      TelemetryProviderUnavailableError: ({ reason }) =>
        Effect.fail(new WorkoutSyncUnavailableError({ operation: FRESH_ACTIVITIES, reason })),
      TelemetryCredentialError: ({ reason }) => Effect.fail(new WorkoutSyncAuthError({ reason })),
      TelemetryInvalidDayRangeError: Effect.die,
      TelemetryDayRangeTooLongError: Effect.die,
    }),
  );

export const pullFreshWorkoutDrafts = (userId: UserId, request: WatchPullRequest) =>
  Effect.gen(function* () {
    const training = yield* TrainingService;
    const day = request.day ?? dayOf(yield* DateTime.now);
    const days = request.days ?? DEFAULT_WATCH_PULL_DAYS;

    yield* syncActivities(userId, lastDays(day, days));

    return yield* training.syncTrainingFromWatch(userId, { day, days });
  });

export const pullWorkoutDrafts = (userId: UserId, range: DayRange) =>
  Effect.gen(function* () {
    const training = yield* TrainingService;

    yield* training.syncTrainingFromWatch(userId, { day: range.to, days: countDays(range) });
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning(
        "Workout Drafts were not pulled after the Sync",
        { userId, ...range },
        cause,
      ),
    ),
  );

export const runScheduledSync = Effect.gen(function* () {
  const telemetry = yield* TelemetryService;
  const training = yield* TrainingService;
  const range = lastDays(dayOf(yield* DateTime.now), SCHEDULED_SYNC_DAYS);

  const { connections, failed, synced, syncedUsers } =
    yield* telemetry.syncActiveConnections(range);

  yield* Effect.logInfo("Scheduled telemetry sync finished", {
    ...range,
    connections,
    synced,
    failed,
  });

  yield* Effect.forEach(
    syncedUsers,
    ({ userId, syncedActivities }) =>
      Effect.gen(function* () {
        if (syncedActivities > 0) {
          yield* pullWorkoutDrafts(userId, range);
        }

        yield* training.autoPushToWatch(userId);
      }),
    { discard: true },
  );
});
