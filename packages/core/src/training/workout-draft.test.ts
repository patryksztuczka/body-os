import { Exercise, ExerciseId, ExerciseName } from "@body-os/domain/training/exercise";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import { TemplateExercise } from "@body-os/domain/training/template";
import { ExerciseWatchAlias, ExerciseWatchAliasId } from "@body-os/domain/training/watch-alias";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { watchExerciseMatcher, workoutDraftFrom } from "./workout-draft.ts";
import type { WatchStrengthSet } from "./workout-sync.provider.ts";

const exercise = (index: number, overrides: Partial<Exercise>) =>
  new Exercise({
    id: ExerciseId.make(`00000000-0000-4000-8000-00000000000${index}`),
    name: ExerciseName.make(`Ćwiczenie ${index}`),
    primaryMuscleGroup: "quadriceps",
    secondaryMuscleGroups: [],
    equipment: "barbell",
    builtIn: true,
    englishName: null,
    garminCategory: null,
    garminExerciseName: null,
    popular: false,
    favourite: false,
    lastUsedAt: null,
    ...overrides,
  });

const backSquat = { garminCategory: "SQUAT", garminExerciseName: "BARBELL_BACK_SQUAT" };

const pullUp = { garminCategory: "PULL_UP", garminExerciseName: "PULL_UP" };

const squat = exercise(1, backSquat);

const pullUps = exercise(2, { ...pullUp, equipment: "bodyweight" });

const ownSquat = exercise(3, { ...backSquat, builtIn: false });

const unmapped = exercise(4, {});

const catalogOf = (...exercises: ReadonlyArray<Exercise>) =>
  new Map(exercises.map((item) => [item.id, item]));

const alias = (garminExerciseName: string | null, exerciseId: ExerciseId) =>
  new ExerciseWatchAlias({
    id: ExerciseWatchAliasId.make("00000000-0000-4000-8000-0000000000a1"),
    garminCategory: "SQUAT",
    garminExerciseName,
    exerciseId,
    createdAt: DateTime.makeUnsafe("2026-12-01T08:00:00.000Z"),
  });

const set = (
  reported: Pick<WatchStrengthSet, "garminCategory" | "garminExerciseName">,
  reps: number | null,
  loadKg: number | null,
  wktStepIndex: number | null = null,
): WatchStrengthSet => ({ ...reported, reps, loadKg, wktStepIndex });

const crossover = { garminCategory: "FLYE", garminExerciseName: "CABLE_CROSSOVER" };

const cableCrossover = exercise(5, crossover);

const pecDeck = exercise(6, { ...crossover, builtIn: false, equipment: "machine" });

const lowCableFlye = exercise(7, { ...crossover, builtIn: false, equipment: "cable" });

const planned = (item: Exercise, warmUpSets = 0) =>
  TemplateExercise.make({
    exerciseId: item.id,
    targetSets: 3,
    targetRepsMin: 5,
    targetRepsMax: 5,
    targetRir: null,
    warmUpSets,
  });

describe("watchExerciseMatcher", () => {
  it("takes the User's alias first, then the exact Garmin exercise", () => {
    const catalog = catalogOf(squat, pullUps, unmapped);

    assert.strictEqual(watchExerciseMatcher(catalog, [])(backSquat)?.id, squat.id);
    assert.strictEqual(
      watchExerciseMatcher(catalog, [alias("BARBELL_BACK_SQUAT", unmapped.id)])(backSquat)?.id,
      unmapped.id,
    );
  });

  it("prefers the User's own Exercise to a built-in one in either order", () => {
    assert.strictEqual(
      watchExerciseMatcher(catalogOf(squat, ownSquat), [])(backSquat)?.id,
      ownSquat.id,
    );
    assert.strictEqual(
      watchExerciseMatcher(catalogOf(ownSquat, squat), [])(backSquat)?.id,
      ownSquat.id,
    );
  });

  it("matches a category without a name only through an alias", () => {
    const catalog = catalogOf(squat, unmapped);
    const category = { garminCategory: "SQUAT", garminExerciseName: null };

    assert.isUndefined(watchExerciseMatcher(catalog, [])(category));
    assert.strictEqual(
      watchExerciseMatcher(catalog, [alias(null, squat.id)])(category)?.id,
      squat.id,
    );
  });

  it("never matches what the watch did not recognise", () => {
    const match = watchExerciseMatcher(catalogOf(squat, unmapped), []);

    assert.isUndefined(match({ garminCategory: null, garminExerciseName: null }));
    assert.isUndefined(match({ garminCategory: "UNKNOWN", garminExerciseName: null }));
  });
});

describe("workoutDraftFrom", () => {
  const matchingOf = (
    exercises: ReadonlyArray<Exercise>,
    aliases: ReadonlyArray<ExerciseWatchAlias> = [],
  ) => {
    const catalog = catalogOf(...exercises);

    return { catalog, match: watchExerciseMatcher(catalog, aliases) };
  };

  const match = matchingOf([squat, pullUps]);

  const exerciseIdsOf = (draft: ReturnType<typeof workoutDraftFrom>) =>
    draft.exercises.map((item) => item.exerciseId);

  const flyes = matchingOf([cableCrossover, pecDeck, lowCableFlye, squat]);

  it("takes the planned Exercise of several that share one Garmin exercise", () => {
    const sets = [set(crossover, 12, 50), set(crossover, 11, 50)];

    assert.strictEqual(flyes.match(crossover)?.id, lowCableFlye.id);
    assert.deepStrictEqual(exerciseIdsOf(workoutDraftFrom(sets, flyes, [planned(pecDeck)])), [
      pecDeck.id,
    ]);
    assert.deepStrictEqual(
      exerciseIdsOf(workoutDraftFrom(sets, flyes, [planned(cableCrossover)])),
      [cableCrossover.id],
    );
    assert.deepStrictEqual(exerciseIdsOf(workoutDraftFrom(sets, flyes, [])), [lowCableFlye.id]);
  });

  it("prefers the planned Exercise to an alias, and the alias to the catalog", () => {
    const aliased = matchingOf(
      [squat, ownSquat, unmapped],
      [alias("BARBELL_BACK_SQUAT", unmapped.id)],
    );

    const sets = [set(backSquat, 5, 100)];

    assert.deepStrictEqual(exerciseIdsOf(workoutDraftFrom(sets, aliased, [planned(squat)])), [
      squat.id,
    ]);
    assert.deepStrictEqual(exerciseIdsOf(workoutDraftFrom(sets, aliased, [planned(pullUps)])), [
      unmapped.id,
    ]);
  });

  it("gives planned Exercises that share a Garmin exercise out in order without a step", () => {
    const draft = workoutDraftFrom(
      [set(crossover, 12, 50), set(backSquat, 5, 100), set(crossover, 15, 15)],
      flyes,
      [planned(pecDeck), planned(squat), planned(lowCableFlye)],
    );

    assert.deepStrictEqual(exerciseIdsOf(draft), [pecDeck.id, squat.id, lowCableFlye.id]);
  });

  it("tells apart neighbours that share a Garmin exercise by the step of the workout", () => {
    const draft = workoutDraftFrom(
      [
        set(crossover, 12, 20, 0),
        set(crossover, 12, 50, 1),
        set(crossover, 12, 50, 1),
        set(crossover, 15, 15, 4),
        set(crossover, 15, 15),
      ],
      flyes,
      [planned(pecDeck, 1), planned(lowCableFlye)],
    );

    assert.deepStrictEqual(
      draft.exercises.map((item) => [item.exerciseId, item.sets.map((logged) => logged.kind)]),
      [
        [pecDeck.id, ["warmUp", "working", "working"]],
        [lowCableFlye.id, ["working", "working"]],
      ],
    );
    assert.deepStrictEqual(draft.draftReview.issues, []);
  });

  it("ignores a step that belongs to another Garmin exercise", () => {
    const draft = workoutDraftFrom([set(backSquat, 5, 100, 0)], flyes, [
      planned(pecDeck),
      planned(squat),
    ]);

    assert.deepStrictEqual(exerciseIdsOf(draft), [squat.id]);
  });

  const kindsOf = (steps: ReadonlyArray<number | null>, warmUpSets: number) =>
    workoutDraftFrom(
      steps.map((step) => set(backSquat, 5, 100, step)),
      match,
      [planned(squat, warmUpSets)],
    ).exercises.flatMap((item) => item.sets.map((logged) => logged.kind));

  it("keeps every Set a Working Set when the User skips the warm-ups on the watch", () => {
    assert.deepStrictEqual(kindsOf([4, 4, 4], 2), ["working", "working", "working"]);
  });

  it("marks as warm-ups only the Sets done on the warm-up steps, however many there are", () => {
    assert.deepStrictEqual(kindsOf([1, 1, 1, 4, 4], 2), [
      "warmUp",
      "warmUp",
      "warmUp",
      "working",
      "working",
    ]);
  });

  it("takes Sets recorded without a step for Working Sets", () => {
    assert.deepStrictEqual(kindsOf([null, null], 1), ["working", "working"]);
  });

  it("groups Sets in a row", () => {
    const draft = workoutDraftFrom(
      [
        set(backSquat, 5, 60, 0),
        set(backSquat, 5, 100, 1),
        set(pullUp, 8, null, 4),
        set(backSquat, 5, 90),
      ],
      match,
      [planned(squat, 1), planned(pullUps)],
    );

    assert.deepStrictEqual(draft.exercises, [
      {
        exerciseId: squat.id,
        sets: [
          { kind: "warmUp", load: 60, reps: 5, rir: null },
          { kind: "working", load: 100, reps: 5, rir: null },
        ],
      },
      { exerciseId: pullUps.id, sets: [{ kind: "working", load: 0, reps: 8, rir: null }] },
      { exerciseId: squat.id, sets: [{ kind: "working", load: 90, reps: 5, rir: null }] },
    ]);
    assert.deepStrictEqual(draft.draftReview.issues, []);
  });

  it("keeps an unmatched exercise for review only", () => {
    const draft = workoutDraftFrom(
      [set({ garminCategory: "UNKNOWN", garminExerciseName: null }, 10, 20)],
      match,
      [],
    );

    assert.deepStrictEqual(draft.exercises, []);
    assert.strictEqual(draft.draftReview.detectedExercises[0]?.sets.length, 1);
    assert.deepStrictEqual(draft.draftReview.issues, [
      DraftIssue.cases.UnmatchedExercise.make({ position: 0 }),
    ]);
  });

  it("reports missing Load, missing reps and a skipped planned Exercise", () => {
    const draft = workoutDraftFrom([set(backSquat, 5, null), set(backSquat, 0, 100)], match, [
      planned(squat),
      planned(pullUps),
    ]);

    assert.deepStrictEqual(draft.draftReview.issues, [
      DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 }),
      DraftIssue.cases.MissingReps.make({ position: 0, setNumber: 2 }),
      DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: pullUps.id }),
    ]);
  });

  it("merges consecutive groups that resolve to the same Exercise while keeping non-consecutive and unmatched groups separate", () => {
    const frontSquat = { garminCategory: "SQUAT", garminExerciseName: "BARBELL_FRONT_SQUAT" };
    const unmatchedCurl = { garminCategory: "CURL", garminExerciseName: "BARBELL_CURL" };
    const unmatchedRow = { garminCategory: "ROW", garminExerciseName: "DUMBBELL_ROW" };

    const matching = matchingOf([squat, pullUps], [alias("BARBELL_FRONT_SQUAT", squat.id)]);

    const draft = workoutDraftFrom(
      [
        set(backSquat, 5, 100),
        set(frontSquat, 5, null),
        set(frontSquat, 0, 100),
        set(pullUp, 8, null),
        set(backSquat, 5, 90),
        set(unmatchedCurl, 10, 30),
        set(unmatchedRow, 12, 40),
      ],
      matching,
      [],
    );

    assert.deepStrictEqual(draft.exercises, [
      {
        exerciseId: squat.id,
        sets: [
          { kind: "working", load: 100, reps: 5, rir: null },
          { kind: "working", load: 0, reps: 5, rir: null },
          { kind: "working", load: 100, reps: 1, rir: null },
        ],
      },
      { exerciseId: pullUps.id, sets: [{ kind: "working", load: 0, reps: 8, rir: null }] },
      { exerciseId: squat.id, sets: [{ kind: "working", load: 90, reps: 5, rir: null }] },
    ]);
    assert.deepStrictEqual(draft.draftReview.detectedExercises, [
      {
        position: 0,
        garminCategory: "SQUAT",
        garminExerciseName: "BARBELL_BACK_SQUAT",
        exerciseId: squat.id,
        sets: [
          { kind: "working", load: 100, reps: 5, rir: null },
          { kind: "working", load: 0, reps: 5, rir: null },
          { kind: "working", load: 100, reps: 1, rir: null },
        ],
      },
      {
        position: 1,
        garminCategory: "PULL_UP",
        garminExerciseName: "PULL_UP",
        exerciseId: pullUps.id,
        sets: [{ kind: "working", load: 0, reps: 8, rir: null }],
      },
      {
        position: 2,
        garminCategory: "SQUAT",
        garminExerciseName: "BARBELL_BACK_SQUAT",
        exerciseId: squat.id,
        sets: [{ kind: "working", load: 90, reps: 5, rir: null }],
      },
      {
        position: 3,
        garminCategory: "CURL",
        garminExerciseName: "BARBELL_CURL",
        exerciseId: null,
        sets: [{ kind: "working", load: 30, reps: 10, rir: null }],
      },
      {
        position: 4,
        garminCategory: "ROW",
        garminExerciseName: "DUMBBELL_ROW",
        exerciseId: null,
        sets: [{ kind: "working", load: 40, reps: 12, rir: null }],
      },
    ]);
    assert.deepStrictEqual(draft.draftReview.issues, [
      DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 2 }),
      DraftIssue.cases.MissingReps.make({ position: 0, setNumber: 3 }),
      DraftIssue.cases.UnmatchedExercise.make({ position: 3 }),
      DraftIssue.cases.UnmatchedExercise.make({ position: 4 }),
    ]);
  });
});
