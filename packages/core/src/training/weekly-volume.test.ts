import { Day } from "@body-os/domain/telemetry/day";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import type { LoggedSet } from "@body-os/domain/training/set";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { weekOf } from "./week.ts";
import { weeklyVolume } from "./weekly-volume.ts";

const bench = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000002"),
  name: ExerciseName.make("Wyciskanie sztangi na ławce płaskiej"),
  primaryMuscleGroup: "chest",
  secondaryMuscleGroups: ["triceps", "shoulders"],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
});

const curl = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000003"),
  name: ExerciseName.make("Uginanie ramion ze sztangą"),
  primaryMuscleGroup: "biceps",
  secondaryMuscleGroups: [],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
});

const catalog = new Map([
  [bench.id, bench],
  [curl.id, curl],
]);

const working: LoggedSet = { kind: "working", load: 80, reps: 8, rir: 2 };

const warmUp: LoggedSet = { kind: "warmUp", load: 40, reps: 10, rir: null };

let sessionNumber = 0;

const session = (
  day: string,
  exercises: ReadonlyArray<{
    readonly exercise: Exercise;
    readonly sets: ReadonlyArray<LoggedSet>;
  }>,
) => {
  sessionNumber += 1;

  return new StrengthSession({
    id: StrengthSessionId.make(
      `00000000-0000-4000-8000-${sessionNumber.toString().padStart(12, "0")}`,
    ),
    day: Day.make(day),
    startedAt: null,
    endedAt: null,
    templateId: null,
    note: null,
    exercises: exercises.map(({ exercise, sets }) => ({ exerciseId: exercise.id, sets })),
    status: "confirmed",
    source: "manual",
    titleSnapshot: null,
    telemetryActivityId: null,
    plannedWorkoutId: null,
    perceivedExertion: null,
    draftReview: null,
    loggedAt: DateTime.makeUnsafe(`${day}T18:00:00Z`),
  });
};

const week = weekOf(Day.make("2026-12-02"));

const volumeOf = (sessions: ReadonlyArray<StrengthSession>) =>
  Object.fromEntries(
    weeklyVolume(week, sessions, catalog).map(({ muscleGroup, workingSets }) => [
      muscleGroup,
      workingSets,
    ]),
  );

describe("weeklyVolume", () => {
  it("counts each Working Set fully for the primary Muscle Group and half for each secondary", () => {
    const volume = volumeOf([
      session("2026-12-01", [{ exercise: bench, sets: [working, working, working] }]),
    ]);

    assert.strictEqual(volume["chest"], 3);
    assert.strictEqual(volume["triceps"], 1.5);
    assert.strictEqual(volume["shoulders"], 1.5);
  });

  it("leaves Warm-up Sets out", () => {
    const volume = volumeOf([
      session("2026-12-01", [{ exercise: curl, sets: [warmUp, warmUp, working] }]),
    ]);

    assert.strictEqual(volume["biceps"], 1);
  });

  it("adds up the Strength Sessions of the week, Monday and Sunday included", () => {
    const volume = volumeOf([
      session("2026-11-30", [{ exercise: curl, sets: [working] }]),
      session("2026-12-06", [{ exercise: curl, sets: [working, working] }]),
    ]);

    assert.strictEqual(volume["biceps"], 3);
  });

  it("leaves out Strength Sessions before and after the week", () => {
    const volume = volumeOf([
      session("2026-11-29", [{ exercise: curl, sets: [working] }]),
      session("2026-12-07", [{ exercise: curl, sets: [working] }]),
    ]);

    assert.strictEqual(volume["biceps"], 0);
  });

  it("lists every Muscle Group, untrained ones at zero", () => {
    const volume = weeklyVolume(week, [], catalog);

    assert.strictEqual(volume.length, 11);
    assert.isTrue(volume.every(({ workingSets }) => workingSets === 0));
  });
});
