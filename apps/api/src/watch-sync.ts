import { countDays, dayOf, lastDays, TelemetryService } from "@body-os/core/telemetry";
import { TrainingService } from "@body-os/core/training";
import type { UserId } from "@body-os/domain/identity/user";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import { DateTime, Effect } from "effect";

const SCHEDULED_SYNC_DAYS = 3;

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
  const range = lastDays(dayOf(yield* DateTime.now), SCHEDULED_SYNC_DAYS);

  const { connections, failed, synced, usersWithActivities } =
    yield* telemetry.syncActiveConnections(range);

  yield* Effect.logInfo("Scheduled telemetry sync finished", {
    ...range,
    connections,
    synced,
    failed,
  });

  yield* Effect.forEach(usersWithActivities, (userId) => pullWorkoutDrafts(userId, range), {
    discard: true,
  });
});
