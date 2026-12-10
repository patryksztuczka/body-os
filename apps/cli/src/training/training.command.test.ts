import { TrainingService } from "@body-os/core/training";
import type { WatchPullRequest } from "@body-os/core/training";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/telemetry";
import {
  PlannedWorkout,
  PlannedWorkoutId,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import {
  DraftIssue,
  StrengthSession,
  StrengthSessionId,
} from "@body-os/domain/training/strength-session";
import { WorkoutSyncAuthError } from "@body-os/domain/training/training.errors";
import { WatchPullSummary, WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Console, DateTime, Effect, Layer } from "effect";
import { Command } from "effect/cli";

import { TrainingCommands } from "./training.command.ts";

const bob = UserId.make("user-bob");

const now = DateTime.makeUnsafe("2026-12-10T12:00:00.000Z");

const today = Day.make("2026-12-10");

const draft = new StrengthSession({
  id: StrengthSessionId.make("00000000-0000-4000-8000-000000000001"),
  day: today,
  startedAt: now,
  endedAt: now,
  templateId: null,
  note: null,
  exercises: [],
  status: "draft",
  source: "garmin",
  titleSnapshot: WorkoutTitle.make("Push A"),
  telemetryActivityId: null,
  plannedWorkoutId: null,
  perceivedExertion: null,
  draftReview: {
    detectedExercises: [
      {
        position: 0,
        garminCategory: null,
        garminExerciseName: null,
        exerciseId: null,
        sets: [],
      },
    ],
    issues: [DraftIssue.cases.UnmatchedExercise.make({ position: 0 })],
  },
  loggedAt: now,
});

const refused = new PlannedWorkout({
  id: PlannedWorkoutId.make("00000000-0000-4000-8000-000000000002"),
  day: today,
  title: WorkoutTitle.make("Pull A"),
  templateId: null,
  recurrenceGroupId: null,
  recurrencePattern: null,
  recurrenceUntil: null,
  status: "planned",
  adjustedForRecovery: false,
  note: null,
  exercises: [],
  garminWorkoutId: null,
  garminScheduleId: null,
  syncStatus: "failed",
  syncError: "Brak odpowiednika na zegarku Garmin dla: Pec Deck.",
  lastSyncedAt: null,
  createdAt: now,
  updatedAt: now,
});

const pulls: Array<WatchPullRequest> = [];

const TrainingFake = Layer.mock(TrainingService)({
  syncTrainingFromWatch: (userId, request) =>
    userId === bob
      ? Effect.fail(new WorkoutSyncAuthError({ reason: "Garmin Connect is not connected" }))
      : Effect.sync(() => {
          pulls.push(request);

          return new WatchPullSummary({
            from: Day.make("2026-12-08"),
            to: today,
            drafts: [draft],
            skippedActivities: 1,
          });
        }),
  pushWorkoutsToWatch: (userId, day) =>
    Effect.succeed(
      new WatchPushSummary({
        from: day ?? today,
        to: Day.make("2026-12-23"),
        pushed: 0,
        failed: userId === bob ? 1 : 0,
        plannedWorkouts: userId === bob ? [refused] : [],
      }),
    ),
  listWorkoutDrafts: () => Effect.succeed([draft]),
});

const printed: Array<string> = [];

const capture = (...args: ReadonlyArray<string>) => {
  printed.push(args.join(" "));
};

const ignore = () => undefined;

const CapturedConsole = Layer.succeed(Console.Console, {
  assert: ignore,
  clear: ignore,
  count: ignore,
  countReset: ignore,
  debug: ignore,
  dir: ignore,
  dirxml: ignore,
  error: capture,
  group: ignore,
  groupCollapsed: ignore,
  groupEnd: ignore,
  info: ignore,
  log: capture,
  table: ignore,
  time: ignore,
  timeEnd: ignore,
  timeLog: ignore,
  trace: ignore,
  warn: ignore,
});

const printedLines = Effect.sync(() => printed.splice(0));

const cli = Command.runWith(
  Command.make("training").pipe(
    Command.withSubcommands([
      TrainingCommands.pull,
      TrainingCommands.push,
      TrainingCommands.drafts,
    ]),
  ),
  { version: "0.0.0" },
);

const draftLine =
  "  2026-12-10  Push A: 1 Exercises, 0 Sets, 1 to check  (00000000-0000-4000-8000-000000000001)";

describe("training commands", () => {
  layer(Layer.mergeAll(TrainingFake, CapturedConsole, NodeServices.layer))((it) => {
    it.effect("pulls the asked Days and prints each new Workout Draft", () =>
      Effect.gen(function* () {
        yield* cli(["pull", "--user", "user-alice", "--day", "2026-12-10", "--days", "3"]);

        assert.deepStrictEqual(pulls, [{ day: today, days: 3 }]);
        assert.deepStrictEqual(yield* printedLines, [
          draftLine,
          "Pulled 2026-12-08 → 2026-12-10: 1 new Workout Drafts, 1 Activities skipped",
        ]);
      }),
    );

    it.effect("says how to connect Garmin when a pull is not authorized", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(cli(["pull", "--user", "user-bob"]));
        const lines = yield* printedLines;

        assert.strictEqual(error._tag, "TrainingCommandFailedError");
        assert.include(lines[0] ?? "", "pnpm cli telemetry connect --user user-bob");
      }),
    );

    it.effect("pushes from the given Day", () =>
      Effect.gen(function* () {
        yield* cli(["push", "--user", "user-alice", "--day", "2026-12-12"]);

        assert.deepStrictEqual(yield* printedLines, [
          "Pushed 2026-12-12 → 2026-12-23: 0 sent, 0 failed",
        ]);
      }),
    );

    it.effect("prints why a Planned Workout was refused and fails", () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(cli(["push", "--user", "user-bob"]));

        assert.strictEqual(error._tag, "TrainingCommandFailedError");
        assert.deepStrictEqual(yield* printedLines, [
          "  2026-12-10  Pull A: failed (Brak odpowiednika na zegarku Garmin dla: Pec Deck.)",
          "Pushed 2026-12-10 → 2026-12-23: 0 sent, 1 failed",
        ]);
      }),
    );

    it.effect("lists the Workout Drafts that wait", () =>
      Effect.gen(function* () {
        yield* cli(["drafts", "--user", "user-alice"]);

        assert.deepStrictEqual(yield* printedLines, [
          draftLine,
          "1 Workout Drafts wait for confirmation",
        ]);
      }),
    );
  });
});
