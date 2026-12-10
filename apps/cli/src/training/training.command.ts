import type { TelemetryStorageError } from "@body-os/core/telemetry";
import { TrainingService } from "@body-os/core/training";
import type { TrainingStorageError, WorkoutSyncError } from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/telemetry";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { WatchPullDays } from "@body-os/domain/training/watch-sync";
import type { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { Console, Effect, Match, Option } from "effect";
import { Command, Flag } from "effect/cli";

import { TrainingCommandFailedError } from "./training.errors.ts";

const DEFAULT_PULL_DAYS = 7;

const formatDraft = ({
  day,
  draftReview,
  exercises,
  id,
  titleSnapshot,
}: StrengthSession): string => {
  const recorded = draftReview?.detectedExercises ?? exercises;
  const sets = recorded.reduce((total, exercise) => total + exercise.sets.length, 0);
  const issues = draftReview?.issues.length ?? 0;

  return `  ${day}  ${titleSnapshot ?? "Untitled"}: ${recorded.length} Exercises, ${sets} Sets, ${issues} to check  (${id})`;
};

const formatPull = ({ drafts, from, skippedActivities, to }: WatchPullSummary) => [
  ...drafts.map(formatDraft),
  `Pulled ${from} → ${to}: ${drafts.length} new Workout Drafts, ${skippedActivities} Activities skipped`,
];

const formatPushed = ({ day, syncError, syncStatus, title }: PlannedWorkout): string =>
  `  ${day}  ${title}: ${syncStatus}${syncError === null ? "" : ` (${syncError})`}`;

const formatPush = ({ failed, from, plannedWorkouts, pushed, to }: WatchPushSummary) => [
  ...plannedWorkouts.map(formatPushed),
  `Pushed ${from} → ${to}: ${pushed} sent, ${failed} failed`,
];

const explain = (
  userId: UserId,
  error: WorkoutSyncError | TrainingStorageError | TelemetryStorageError,
): string =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      WorkoutSyncAuthError: ({ reason }) =>
        `Garmin cannot be used for ${userId}: ${reason}. Run \`pnpm cli telemetry connect --user ${userId} --email <garmin email>\`.`,
      WorkoutSyncUnavailableError: ({ operation, reason }) =>
        `Garmin Connect failed during ${operation}: ${reason}`,
      WorkoutSyncValidationError: ({ operation, reason }) =>
        `Garmin Connect refused ${operation}: ${reason}`,
      TrainingStorageError: ({ operation }) =>
        `Postgres failed during ${operation}. Check DATABASE_URL and that \`pnpm db:up\` is running.`,
      TelemetryStorageError: ({ operation }) =>
        `Postgres failed during ${operation}. Check DATABASE_URL and that \`pnpm db:up\` is running.`,
    }),
  );

const explainFailures = (userId: UserId) =>
  Effect.catch((error: WorkoutSyncError | TrainingStorageError | TelemetryStorageError) => {
    const reason = explain(userId, error);

    return Console.error(reason).pipe(
      Effect.andThen(Effect.fail(new TrainingCommandFailedError({ reason }))),
    );
  });

const printLines = (lines: ReadonlyArray<string>) =>
  Effect.forEach(lines, (line) => Console.log(line), { discard: true });

const user = Flag.String("user").pipe(
  Flag.withSchema(UserId),
  Flag.withDescription("Id of the User whose workouts to sync"),
);

const pull = Command.make(
  "pull",
  {
    user,
    day: Flag.String("day").pipe(
      Flag.withSchema(Day),
      Flag.optional,
      Flag.withDescription("Last Day to look at (YYYY-MM-DD); today (UTC) by default"),
    ),
    days: Flag.Int("days").pipe(
      Flag.withSchema(WatchPullDays),
      Flag.withDefault(DEFAULT_PULL_DAYS),
      Flag.withDescription("How many Days to look at, ending on --day"),
    ),
  },
  Effect.fn("cli.training.pull")(function* ({ user: userId, day, days }) {
    const training = yield* TrainingService;

    const summary = yield* training
      .syncTrainingFromWatch(userId, { day: Option.getOrUndefined(day), days })
      .pipe(explainFailures(userId));

    yield* printLines(formatPull(summary));
  }),
).pipe(
  Command.withDescription("Turn synced strength Activities into Workout Drafts, with their sets"),
);

const push = Command.make(
  "push",
  {
    user,
    day: Flag.String("day").pipe(
      Flag.withSchema(Day),
      Flag.optional,
      Flag.withDescription("First Day to send (YYYY-MM-DD); today (UTC) by default"),
    ),
  },
  Effect.fn("cli.training.push")(function* ({ user: userId, day }) {
    const training = yield* TrainingService;

    const summary = yield* training
      .pushWorkoutsToWatch(userId, Option.getOrUndefined(day))
      .pipe(explainFailures(userId));

    yield* printLines(formatPush(summary));

    if (summary.failed > 0) {
      return yield* new TrainingCommandFailedError({
        reason: `${summary.failed} Planned Workouts were not sent`,
      });
    }
  }),
).pipe(Command.withDescription("Send upcoming Planned Workouts to the Garmin calendar"));

const drafts = Command.make(
  "drafts",
  { user },
  Effect.fn("cli.training.drafts")(function* ({ user: userId }) {
    const training = yield* TrainingService;
    const waiting = yield* training.listWorkoutDrafts(userId).pipe(explainFailures(userId));

    yield* printLines([
      ...waiting.map(formatDraft),
      `${waiting.length} Workout Drafts wait for confirmation`,
    ]);
  }),
).pipe(Command.withDescription("List the Workout Drafts that wait for confirmation"));

export const TrainingCommands = { pull, push, drafts };
