import { Day } from "@body-os/domain/telemetry/day";
import { estimateE1rm } from "@body-os/domain/training/e1rm";
import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { MAX_LOAD_KG, MAX_RIR, Reps } from "@body-os/domain/training/set";
import type { LoggedSet } from "@body-os/domain/training/set";
import { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Schema } from "effect";

import { e1rmProgression, topE1rm } from "./e1rm.ts";

const squat = new Exercise({
  id: ExerciseId.make("00000000-0000-4000-8000-000000000001"),
  name: ExerciseName.make("Przysiad ze sztangą"),
  primaryMuscleGroup: "quadriceps",
  secondaryMuscleGroups: ["glutes"],
  equipment: "barbell",
  builtIn: true,
  englishName: null,
  garminCategory: null,
  garminExerciseName: null,
  popular: false,
  favourite: false,
  lastUsedAt: null,
});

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

const LoadHundredths = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: MAX_LOAD_KG * 100 }),
);

const RirHalves = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: MAX_RIR * 2 }));

const catalog = new Map([
  [squat.id, squat],
  [bench.id, bench],
]);

const working = (load: number, reps: number, rir: number | null = null): LoggedSet => ({
  kind: "working",
  load,
  reps,
  rir,
});

const warmUp = (load: number, reps: number): LoggedSet => ({
  kind: "warmUp",
  load,
  reps,
  rir: null,
});

const session = (
  id: string,
  day: string,
  loggedAt: string,
  exercises: ReadonlyArray<{
    readonly exercise: Exercise;
    readonly sets: ReadonlyArray<LoggedSet>;
  }>,
) =>
  new StrengthSession({
    id: StrengthSessionId.make(id),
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
    loggedAt: DateTime.makeUnsafe(loggedAt),
  });

describe("estimateE1rm", () => {
  it("is the Epley estimate on the reps done", () => {
    assert.strictEqual(estimateE1rm(working(100, 5, 0)), 116.7);
  });

  it("adds the reps in reserve to the reps done", () => {
    assert.strictEqual(estimateE1rm(working(100, 5, 2)), 123.3);
  });

  it("counts half a rep in reserve", () => {
    assert.strictEqual(estimateE1rm(working(80, 8, 1.5)), 105.3);
  });

  it("treats a Set without RIR as taken to failure", () => {
    assert.strictEqual(estimateE1rm(working(100, 5)), estimateE1rm(working(100, 5, 0)));
  });

  it("is the Load itself for a single rep to failure", () => {
    assert.strictEqual(estimateE1rm(working(140, 1, 0)), 140);
  });

  it("is above the Load for a single rep with reps in reserve", () => {
    assert.strictEqual(estimateE1rm(working(140, 1, 1)), 149.3);
  });

  it.prop(
    "is never below the Load by more than the rounding",
    [LoadHundredths, Reps, RirHalves],
    ([hundredths, reps, halves]) =>
      estimateE1rm(working(hundredths / 100, reps, halves / 2)) >= hundredths / 100 - 0.05,
  );

  it.prop(
    "never falls when reps grow at the same Load and RIR",
    [LoadHundredths, Reps.check(Schema.isLessThanOrEqualTo(99)), RirHalves],
    ([hundredths, reps, halves]) =>
      estimateE1rm(working(hundredths / 100, reps + 1, halves / 2)) >=
      estimateE1rm(working(hundredths / 100, reps, halves / 2)),
  );
});

describe("topE1rm", () => {
  it("takes the best Working Set and ignores Warm-up Sets", () => {
    assert.strictEqual(topE1rm([warmUp(200, 5), working(100, 5, 0), working(105, 3, 1)]), 119);
  });

  it("is null without a Working Set", () => {
    assert.isNull(topE1rm([warmUp(60, 10)]));
  });
});

describe("e1rmProgression", () => {
  it("gives each Exercise one point per Strength Session, oldest first", () => {
    const progression = e1rmProgression(
      [
        session("00000000-0000-4000-8000-0000000000b2", "2026-12-03", "2026-12-03T18:00:00Z", [
          { exercise: squat, sets: [working(110, 5, 1)] },
        ]),
        session("00000000-0000-4000-8000-0000000000b1", "2026-12-01", "2026-12-01T18:00:00Z", [
          { exercise: squat, sets: [warmUp(60, 8), working(100, 5, 1), working(105, 5, 0)] },
          { exercise: bench, sets: [warmUp(40, 10)] },
        ]),
      ],
      catalog,
    );

    assert.deepStrictEqual(progression, [
      {
        exerciseId: squat.id,
        exerciseName: squat.name,
        points: [
          {
            strengthSessionId: StrengthSessionId.make("00000000-0000-4000-8000-0000000000b1"),
            day: Day.make("2026-12-01"),
            e1rm: 122.5,
          },
          {
            strengthSessionId: StrengthSessionId.make("00000000-0000-4000-8000-0000000000b2"),
            day: Day.make("2026-12-03"),
            e1rm: 132,
          },
        ],
      },
    ]);
  });

  it("takes the best of an Exercise done twice in one Strength Session", () => {
    const [squatProgression] = e1rmProgression(
      [
        session("00000000-0000-4000-8000-0000000000b1", "2026-12-01", "2026-12-01T18:00:00Z", [
          { exercise: squat, sets: [working(100, 5, 1)] },
          { exercise: bench, sets: [working(80, 5, 1)] },
          { exercise: squat, sets: [working(90, 10, 0)] },
        ]),
      ],
      catalog,
    ).filter((progression) => progression.exerciseId === squat.id);

    assert.deepStrictEqual(
      squatProgression?.points.map((point) => point.e1rm),
      [120],
    );
  });

  it("orders Exercises by name", () => {
    const progression = e1rmProgression(
      [
        session("00000000-0000-4000-8000-0000000000b1", "2026-12-01", "2026-12-01T18:00:00Z", [
          { exercise: squat, sets: [working(100, 5, 1)] },
          { exercise: bench, sets: [working(80, 5, 1)] },
        ]),
      ],
      catalog,
    );

    assert.deepStrictEqual(
      progression.map((exercise) => exercise.exerciseName),
      [squat.name, bench.name],
    );
  });
});
