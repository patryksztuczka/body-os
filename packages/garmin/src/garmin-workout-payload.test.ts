import type { CompiledWatchExercise, CompiledWatchWorkout } from "@body-os/core/training";
import {
  estimateGarminStepCount,
  garminStepLayout,
  MAX_WATCH_STEPS,
  WorkoutTitle,
} from "@body-os/domain/training/planned-workout";
import { assert, describe, it } from "@effect/vitest";
import { Result } from "effect";

import {
  compileGarminStrengthWorkout,
  parseGarminActivityDetail,
  parseGarminExerciseSets,
} from "./garmin-workout-payload.ts";
import type { GarminWorkoutStep } from "./garmin-workout-payload.ts";

const benchPress: CompiledWatchExercise = {
  name: "Wyciskanie sztangi",
  garminCategory: "BENCH_PRESS",
  garminExerciseName: "BARBELL_BENCH_PRESS",
  warmUpSets: 0,
  workingSets: 3,
  repsMin: 8,
  repsMax: 12,
  loadKg: 80,
  restSeconds: 120,
};

const workoutOf = (...exercises: ReadonlyArray<CompiledWatchExercise>): CompiledWatchWorkout => ({
  title: WorkoutTitle.make("Push A"),
  note: null,
  exercises,
});

const stepsOf = (...exercises: ReadonlyArray<CompiledWatchExercise>) =>
  Result.getOrThrow(compileGarminStrengthWorkout(workoutOf(...exercises))).workoutSegments.flatMap(
    ({ workoutSteps }) => workoutSteps,
  );

const refusalOf = (...exercises: ReadonlyArray<CompiledWatchExercise>) =>
  Result.getOrThrow(Result.flip(compileGarminStrengthWorkout(workoutOf(...exercises)))).reason;

const depthFirst = (steps: ReadonlyArray<GarminWorkoutStep>): ReadonlyArray<GarminWorkoutStep> =>
  steps.flatMap((step) => (step.type === "RepeatGroupDTO" ? [step, ...step.workoutSteps] : [step]));

const lapButton = {
  conditionTypeId: 1,
  conditionTypeKey: "lap.button",
  displayOrder: 1,
  displayable: true,
} as const;

const noTarget = {
  workoutTargetTypeId: 1,
  workoutTargetTypeKey: "no.target",
  displayOrder: 1,
} as const;

const descriptionsOf = (exercise: CompiledWatchExercise) =>
  depthFirst(stepsOf(exercise)).flatMap((step) =>
    step.type === "ExecutableStepDTO" && step.description !== null ? [step.description] : [],
  );

describe("compileGarminStrengthWorkout", () => {
  it("wraps working sets in a repeat group that ends sets on the lap button", () => {
    const strength = {
      sportTypeId: 5,
      sportTypeKey: "strength_training",
      displayOrder: 5,
    } as const;

    assert.deepEqual(Result.getOrThrow(compileGarminStrengthWorkout(workoutOf(benchPress))), {
      workoutName: "Push A",
      description: null,
      sportType: strength,
      workoutSegments: [
        {
          segmentOrder: 1,
          sportType: strength,
          workoutSteps: [
            {
              type: "RepeatGroupDTO",
              stepOrder: 1,
              childStepId: 1,
              stepType: { stepTypeId: 6, stepTypeKey: "repeat", displayOrder: 6 },
              numberOfIterations: 3,
              smartRepeat: false,
              skipLastRestStep: true,
              endCondition: {
                conditionTypeId: 7,
                conditionTypeKey: "iterations",
                displayOrder: 7,
                displayable: false,
              },
              endConditionValue: 3,
              workoutSteps: [
                {
                  type: "ExecutableStepDTO",
                  stepOrder: 2,
                  childStepId: 1,
                  stepType: { stepTypeId: 3, stepTypeKey: "interval", displayOrder: 3 },
                  description: "8–12 powt. · 80 kg",
                  endCondition: lapButton,
                  endConditionValue: null,
                  targetType: noTarget,
                  category: "BENCH_PRESS",
                  exerciseName: "BARBELL_BENCH_PRESS",
                  weightValue: 80,
                  weightUnit: { unitId: 8, unitKey: "kilogram", factor: 1000 },
                },
                {
                  type: "ExecutableStepDTO",
                  stepOrder: 3,
                  childStepId: 1,
                  stepType: { stepTypeId: 5, stepTypeKey: "rest", displayOrder: 5 },
                  description: null,
                  endCondition: {
                    conditionTypeId: 2,
                    conditionTypeKey: "time",
                    displayOrder: 2,
                    displayable: true,
                  },
                  endConditionValue: 120,
                  targetType: noTarget,
                  category: null,
                  exerciseName: null,
                  weightValue: null,
                  weightUnit: null,
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it("ends the rest on the lap button when no rest time is planned", () => {
    const rest = depthFirst(stepsOf({ ...benchPress, restSeconds: null })).at(-1);

    assert.deepEqual(rest?.endCondition, lapButton);
    assert.isNull(rest?.endConditionValue);
  });

  it("sends a single working set without a repeat group", () => {
    const [step, ...others] = stepsOf({ ...benchPress, workingSets: 1 });

    assert.deepEqual(others, []);
    assert.strictEqual(step?.type, "ExecutableStepDTO");
    assert.isNull(step?.childStepId);
  });

  it("describes reps and Load the way the watch shows them", () => {
    assert.deepEqual(descriptionsOf({ ...benchPress, repsMin: 10, repsMax: 10 }), [
      "10 powt. · 80 kg",
    ]);
    assert.deepEqual(descriptionsOf({ ...benchPress, loadKg: 22.5 }), ["8–12 powt. · 22,5 kg"]);
    assert.deepEqual(descriptionsOf({ ...benchPress, loadKg: null }), ["8–12 powt."]);
    assert.deepEqual(descriptionsOf({ ...benchPress, loadKg: 0 }), ["8–12 powt."]);
    assert.deepEqual(descriptionsOf({ ...benchPress, warmUpSets: 1 }), [
      "Rozgrzewka",
      "8–12 powt. · 80 kg",
    ]);
  });

  it("leaves out the working weight on warm-up steps", () => {
    const [warmUp] = depthFirst(stepsOf({ ...benchPress, warmUpSets: 1 }));

    assert.isTrue(
      warmUp?.type === "ExecutableStepDTO" &&
        warmUp.weightValue === null &&
        warmUp.weightUnit === null,
    );
  });

  it("leaves out the weight for an exercise without a Load", () => {
    const [, set] = depthFirst(stepsOf({ ...benchPress, loadKg: 0 }));

    assert.isTrue(
      set?.type === "ExecutableStepDTO" && set.weightValue === null && set.weightUnit === null,
    );
  });

  it("numbers steps depth first and groups one after another", () => {
    const steps = depthFirst(
      stepsOf({ ...benchPress, warmUpSets: 2 }, { ...benchPress, warmUpSets: 1, workingSets: 4 }),
    );

    assert.deepEqual(
      steps.map(({ childStepId, stepOrder, stepType }) => [
        stepOrder,
        stepType.stepTypeKey,
        childStepId,
      ]),
      [
        [1, "repeat", 1],
        [2, "warmup", 1],
        [3, "rest", 1],
        [4, "repeat", 2],
        [5, "interval", 2],
        [6, "rest", 2],
        [7, "warmup", null],
        [8, "repeat", 3],
        [9, "interval", 3],
        [10, "rest", 3],
      ],
    );
  });

  it("emits as many steps as the estimate counts", () => {
    for (const warmUpSets of [0, 1, 2, 3]) {
      for (const workingSets of [1, 2, 5]) {
        assert.strictEqual(
          depthFirst(stepsOf({ ...benchPress, warmUpSets, workingSets })).length,
          estimateGarminStepCount([{ warmUpSets, targetSets: workingSets }]),
        );
      }
    }
  });

  it("puts warm-up and working sets on the steps the layout says", () => {
    const exercises = [
      { ...benchPress, warmUpSets: 2 },
      { ...benchPress, warmUpSets: 1, workingSets: 1 },
      { ...benchPress, warmUpSets: 0, workingSets: 4 },
    ];

    const ranges = garminStepLayout(
      exercises.map(({ warmUpSets, workingSets }) => ({ warmUpSets, targetSets: workingSets })),
    );

    const stepKeys = depthFirst(stepsOf(...exercises)).map(({ stepType }) => stepType.stepTypeKey);

    assert.deepEqual(
      ranges.map(({ firstStep, firstWorkingStep, afterLastStep }) => [
        stepKeys.slice(firstStep, firstWorkingStep),
        stepKeys.slice(firstWorkingStep, afterLastStep),
      ]),
      [
        [
          ["repeat", "warmup", "rest"],
          ["repeat", "interval", "rest"],
        ],
        [["warmup"], ["interval"]],
        [[], ["repeat", "interval", "rest"]],
      ],
    );
  });

  it("names every exercise that is not linked to Garmin once", () => {
    const reason = refusalOf(
      benchPress,
      { ...benchPress, name: "Pec Deck", garminCategory: null },
      { ...benchPress, name: "Face Pull", garminExerciseName: null },
      { ...benchPress, name: "Pec Deck", garminCategory: null },
    );

    assert.strictEqual(reason, "Brak odpowiednika na zegarku Garmin dla: Pec Deck, Face Pull.");
  });

  it("accepts 50 steps and refuses 51", () => {
    const single = { ...benchPress, workingSets: 1 };
    const full = Array.from({ length: MAX_WATCH_STEPS }, () => single);

    assert.strictEqual(stepsOf(...full).length, 50);
    assert.strictEqual(
      refusalOf(...full, single),
      "The workout takes 51 steps and the watch holds at most 50",
    );
  });
});

describe("parseGarminExerciseSets", () => {
  it("keeps active sets and converts grams to kilograms", () => {
    const exercises = [{ category: "CURL", name: "DUMBBELL_CURL", probability: 99 }];

    assert.deepEqual(
      parseGarminExerciseSets({
        exerciseSets: [
          { setType: "ACTIVE", repetitionCount: 10, weight: 14_500, wktStepIndex: 0, exercises },
          { setType: "REST", repetitionCount: null, weight: null, wktStepIndex: 1, exercises: [] },
          { setType: "ACTIVE", repetitionCount: null, weight: -1, wktStepIndex: null, exercises },
        ],
      }),
      [
        {
          garminCategory: "CURL",
          garminExerciseName: "DUMBBELL_CURL",
          reps: 10,
          loadKg: 14.5,
          wktStepIndex: 0,
        },
        {
          garminCategory: "CURL",
          garminExerciseName: "DUMBBELL_CURL",
          reps: null,
          loadKg: null,
          wktStepIndex: null,
        },
      ],
    );
  });

  it("prefers the likeliest recognised exercise over an unknown one", () => {
    const [set] = parseGarminExerciseSets({
      exerciseSets: [
        {
          setType: "ACTIVE",
          exercises: [
            { category: "UNKNOWN", name: null, probability: 90 },
            { category: "ROW", name: null, probability: 20 },
            { category: "FLYE", name: "CABLE_CROSSOVER", probability: 60 },
            { category: "SQUAT", name: null, probability: 0 },
          ],
        },
      ],
    });

    assert.strictEqual(set?.garminCategory, "FLYE");
    assert.strictEqual(set?.garminExerciseName, "CABLE_CROSSOVER");
  });

  it("keeps an unknown exercise when nothing was recognised and reads none as null", () => {
    const sets = parseGarminExerciseSets({
      exerciseSets: [
        { setType: "ACTIVE", exercises: [{ category: "UNKNOWN", name: null, probability: 0 }] },
        { setType: "ACTIVE", exercises: null },
      ],
    });

    assert.deepEqual(
      sets.map(({ garminCategory }) => garminCategory),
      ["UNKNOWN", null],
    );
  });

  it("reads an activity without sets as no sets", () => {
    assert.deepEqual(parseGarminExerciseSets({ exerciseSets: null }), []);
  });
});

describe("parseGarminActivityDetail", () => {
  it("links the pushed workout and scales the exertion to 1-10", () => {
    const exertionOf = (directWorkoutRpe: number | null) =>
      parseGarminActivityDetail({ summaryDTO: { directWorkoutRpe } }).perceivedExertion;

    assert.strictEqual(
      parseGarminActivityDetail({ metadataDTO: { associatedWorkoutId: 1234 } }).externalWorkoutId,
      "1234",
    );
    assert.deepEqual([0, 4, 70, 100, 140, null].map(exertionOf), [null, 1, 7, 10, 10, null]);
  });

  it("reads an activity with no details as unlinked and unrated", () => {
    assert.deepEqual(parseGarminActivityDetail({}), {
      externalWorkoutId: null,
      perceivedExertion: null,
    });
  });
});
