import {
  Exercise,
  GarminCategory,
  GarminExerciseName,
  UNKNOWN_GARMIN_CATEGORY,
} from "@body-os/domain/training/exercise";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import type { DetectedExercise } from "@body-os/domain/training/strength-session";
import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  addEditedExercise,
  addEditedSet,
  changeEditedSet,
  draftReviewOf,
  editedExercisesOf,
  editOfDraft,
  editOfSession,
  exerciseIssueCount,
  matchEditedExercise,
  reassignEditedSet,
  removeEditedExercise,
  removeEditedSet,
  skippedExercisesOf,
} from "./session-edit.ts";
import {
  bench,
  catalog,
  row,
  squat,
  strengthSessionOf,
  today,
} from "./testing/training-in-memory.ts";

const pullUp = new Exercise(Object.assign({}, row, { equipment: "bodyweight" as const }));

const detected = (position: number, changes: Partial<DetectedExercise> = {}): DetectedExercise => ({
  position,
  garminCategory: GarminCategory.make("ROW"),
  garminExerciseName: GarminExerciseName.make("CHEST_SUPPORTED_ROW"),
  exerciseId: null,
  sets: [{ kind: "working", load: 0, reps: 8, rir: null }],
  ...changes,
});

const draftOf = (
  detectedExercises: ReadonlyArray<DetectedExercise>,
  issues: ReadonlyArray<DraftIssue>,
) =>
  strengthSessionOf("00000000-0000-4000-a000-000000000031", {
    day: today,
    exercises: [],
    status: "draft",
    source: "garmin",
    draftReview: { detectedExercises, issues },
  });

const twoRows = editOfDraft(
  draftOf(
    [detected(0), detected(1)],
    [
      DraftIssue.cases.UnmatchedExercise.make({ position: 0 }),
      DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 }),
      DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
      DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 1 }),
    ],
  ),
  catalog,
);

const keyOf = (edit: typeof twoRows, index: number) => edit.exercises[index]!.key;

const session = strengthSessionOf("00000000-0000-4000-a000-000000000021", {
  day: today,
  exercises: [
    {
      exerciseId: bench.id,
      sets: [
        { kind: "warmUp", load: 40, reps: 10, rir: null },
        { kind: "working", load: 82.5, reps: 8, rir: 1.5 },
      ],
    },
  ],
});

describe("editOfDraft", () => {
  it("blanks a field the watch did not record and keeps the ones it did", () => {
    const [first] = twoRows.exercises;

    expect(first?.sets).toMatchObject([{ load: "", reps: "8" }]);
    expect(first?.flagged).toBe(true);
    expect(exerciseIssueCount(first!)).toBe(2);
    expect(editedExercisesOf(twoRows)).toStrictEqual(Option.none());
  });

  it("lists the planned Exercises that were skipped", () => {
    expect(
      skippedExercisesOf(
        draftOf([], [DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: squat.id })]),
      ),
    ).toStrictEqual([squat.id]);
  });
  it("merges consecutive identical Exercises on init while keeping unmatched and non-consecutive separate", () => {
    const draft = editOfDraft(
      draftOf(
        [
          detected(0, {
            exerciseId: bench.id,
            sets: [{ kind: "working", load: 80, reps: 8, rir: null }],
          }),
          detected(1, {
            exerciseId: bench.id,
            sets: [{ kind: "working", load: 82.5, reps: 6, rir: null }],
          }),
          detected(2, { exerciseId: null }),
          detected(3, { exerciseId: null }),
          detected(4, {
            exerciseId: bench.id,
            sets: [{ kind: "working", load: 75, reps: 10, rir: null }],
          }),
        ],
        [DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 1 })],
      ),
      catalog,
    );

    expect(draft.exercises).toHaveLength(4);
    expect(Option.getOrThrow(draft.exercises[0]!.exercise).id).toBe(bench.id);
    expect(draft.exercises[0]!.flagged).toBe(true);
    expect(draft.exercises[0]!.sets).toMatchObject([
      { load: "80", reps: "8" },
      { load: "", reps: "6" },
    ]);
    expect(draft.exercises[1]!.exercise).toStrictEqual(Option.none());
    expect(draft.exercises[2]!.exercise).toStrictEqual(Option.none());
    expect(Option.getOrThrow(draft.exercises[3]!.exercise).id).toBe(bench.id);

    const repeated = editOfSession(
      strengthSessionOf("00000000-0000-4000-a000-000000000025", {
        day: today,
        exercises: [
          { exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: null }] },
          { exerciseId: bench.id, sets: [{ kind: "working", load: 85, reps: 6, rir: null }] },
          { exerciseId: row.id, sets: [{ kind: "working", load: 60, reps: 10, rir: null }] },
          { exerciseId: bench.id, sets: [{ kind: "working", load: 75, reps: 10, rir: null }] },
        ],
      }),
      catalog,
    );

    expect(
      repeated.exercises.map(({ exercise, sets }) => [Option.getOrThrow(exercise).id, sets.length]),
    ).toStrictEqual([
      [bench.id, 2],
      [row.id, 1],
      [bench.id, 1],
    ]);
  });
});

describe("matchEditedExercise", () => {
  it("matches every Exercise with the same watch name and merges consecutive matches", () => {
    const matched = matchEditedExercise(keyOf(twoRows, 0), row)(twoRows);

    expect(matched.exercises).toHaveLength(1);
    expect(Option.getOrThrow(matched.exercises[0]!.exercise).id).toBe(row.id);
    expect(matched.exercises[0]!.sets).toHaveLength(2);
  });

  it("keeps non-consecutive Exercises with the same watch name separate after matching", () => {
    const separated = editOfDraft(
      draftOf(
        [
          detected(0),
          detected(1, {
            garminCategory: GarminCategory.make("BENCH_PRESS"),
            garminExerciseName: GarminExerciseName.make("BARBELL_BENCH_PRESS"),
            exerciseId: bench.id,
          }),
          detected(2),
        ],
        [],
      ),
      catalog,
    );

    const matched = matchEditedExercise(keyOf(separated, 0), row)(separated);

    expect(matched.exercises.map(({ exercise }) => Option.getOrThrow(exercise).id)).toStrictEqual([
      row.id,
      bench.id,
      row.id,
    ]);
  });

  it("fills a missing Load with 0 for a bodyweight Exercise", () => {
    const matched = matchEditedExercise(keyOf(twoRows, 0), pullUp)(twoRows);

    expect(Option.getOrThrow(editedExercisesOf(matched))).toMatchObject([
      {
        exerciseId: pullUp.id,
        sets: [
          { load: 0, reps: 8 },
          { load: 0, reps: 8 },
        ],
      },
    ]);
  });
});

describe("reassignEditedSet", () => {
  const threeSets = editOfSession(
    strengthSessionOf("00000000-0000-4000-a000-000000000026", {
      day: today,
      exercises: [
        { exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5, rir: null }] },
        {
          exerciseId: bench.id,
          sets: [
            { kind: "working", load: 80, reps: 8, rir: null },
            { kind: "working", load: 82.5, reps: 6, rir: null },
            { kind: "working", load: 85, reps: 5, rir: null },
          ],
        },
        { exerciseId: row.id, sets: [{ kind: "working", load: 60, reps: 10, rir: null }] },
      ],
    }),
    catalog,
  );

  it("splits around a middle Set and merges all three back when reassigned back", () => {
    const benchCard = threeSets.exercises[1]!;
    const middleSet = benchCard.sets[1]!;

    const split = reassignEditedSet(benchCard.key, middleSet.key, squat)(threeSets);

    expect(
      split.exercises.map(({ exercise, sets }) => [
        Option.getOrThrow(exercise).id,
        sets.map(({ load }) => load),
      ]),
    ).toStrictEqual([
      [squat.id, ["100"]],
      [bench.id, ["80"]],
      [squat.id, ["82,5"]],
      [bench.id, ["85"]],
      [row.id, ["60"]],
    ]);

    const movedCard = split.exercises[2]!;
    const reunited = reassignEditedSet(movedCard.key, middleSet.key, bench)(split);

    expect(
      reunited.exercises.map(({ exercise, sets }) => [
        Option.getOrThrow(exercise).id,
        sets.map(({ load }) => load),
      ]),
    ).toStrictEqual([
      [squat.id, ["100"]],
      [bench.id, ["80", "82,5", "85"]],
      [row.id, ["60"]],
    ]);
  });

  it("merges the first Set into a preceding matching Exercise and the last into a following one", () => {
    const benchCard = threeSets.exercises[1]!;
    const movedFirst = reassignEditedSet(benchCard.key, benchCard.sets[0]!.key, squat)(threeSets);

    expect(
      movedFirst.exercises.map(({ exercise, sets }) => [
        Option.getOrThrow(exercise).id,
        sets.map(({ load }) => load),
      ]),
    ).toStrictEqual([
      [squat.id, ["100", "80"]],
      [bench.id, ["82,5", "85"]],
      [row.id, ["60"]],
    ]);

    const nextBench = movedFirst.exercises[1]!;
    const movedLast = reassignEditedSet(nextBench.key, nextBench.sets[1]!.key, row)(movedFirst);

    expect(
      movedLast.exercises.map(({ exercise, sets }) => [
        Option.getOrThrow(exercise).id,
        sets.map(({ load }) => load),
      ]),
    ).toStrictEqual([
      [squat.id, ["100", "80"]],
      [bench.id, ["82,5"]],
      [row.id, ["85", "60"]],
    ]);
  });

  it("preserves watchName when reassigning the only Set and fills blank Load for bodyweight", () => {
    const single = editOfDraft(
      draftOf([detected(0)], [DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 })]),
      catalog,
    );

    const card = single.exercises[0]!;
    const moved = reassignEditedSet(card.key, card.sets[0]!.key, pullUp)(single);

    expect(moved.exercises).toHaveLength(1);
    expect(moved.exercises[0]!.watchName).toStrictEqual(card.watchName);
    expect(moved.exercises[0]!.sets[0]!.load).toBe("0");
  });

  it("does nothing when the Exercise already matches or the keys are missing", () => {
    const benchCard = threeSets.exercises[1]!;

    expect(reassignEditedSet(benchCard.key, benchCard.sets[0]!.key, bench)(threeSets)).toBe(
      threeSets,
    );
    expect(reassignEditedSet(999, benchCard.sets[0]!.key, row)(threeSets)).toBe(threeSets);
    expect(reassignEditedSet(benchCard.key, 999, row)(threeSets)).toBe(threeSets);
  });
});

describe("editing a Strength Session", () => {
  const edit = editOfSession(session, catalog);
  const key = keyOf(edit, 0);
  const [warmUp, working] = edit.exercises[0]!.sets;

  it("gives back the same Sets when nothing changed", () => {
    expect(editedExercisesOf(edit)).toStrictEqual(
      Option.some([
        {
          exerciseId: bench.id,
          sets: [
            { kind: "warmUp", load: 40, reps: 10 },
            { kind: "working", load: 82.5, reps: 8, rir: 1.5 },
          ],
        },
      ]),
    );
  });

  it("copies the last Load and reps into a new Set and refuses a wrong one", () => {
    const longer = addEditedSet(key)(edit);
    const added = longer.exercises[0]!.sets.at(-1)!;

    expect(added).toMatchObject({ load: "82,5", reps: "8", rir: Option.none() });
    expect(editedExercisesOf(changeEditedSet(key, added.key, { reps: "0" })(longer))).toStrictEqual(
      Option.none(),
    );
  });

  it("drops an Exercise with its last Set and has nothing to save when none is left", () => {
    const shorter = removeEditedSet(key, warmUp!.key)(edit);

    expect(shorter.exercises).toHaveLength(1);

    const empty = removeEditedSet(key, working!.key)(shorter);

    expect(empty.exercises).toStrictEqual([]);
    expect(editedExercisesOf(empty)).toStrictEqual(Option.none());
  });

  it("adds an Exercise under a key of its own and removes only that one", () => {
    const longer = addEditedExercise(squat)(edit);

    expect(new Set(longer.exercises.map((exercise) => exercise.key)).size).toBe(2);
    expect(removeEditedExercise(keyOf(longer, 1))(longer).exercises).toStrictEqual(edit.exercises);
  });

  it("merges consecutive Exercises after adding the same one or removing the one between them", () => {
    const mergedOnAdd = addEditedExercise(bench)(edit);

    expect(mergedOnAdd.exercises).toHaveLength(1);
    expect(mergedOnAdd.exercises[0]!.sets).toHaveLength(3);

    const sandwich = addEditedExercise(bench)(addEditedExercise(squat)(edit));

    expect(sandwich.exercises).toHaveLength(3);

    const mergedOnRemoveExercise = removeEditedExercise(keyOf(sandwich, 1))(sandwich);

    expect(mergedOnRemoveExercise.exercises).toHaveLength(1);
    expect(mergedOnRemoveExercise.exercises[0]!.sets).toHaveLength(3);

    const middleCard = sandwich.exercises[1]!;
    const mergedOnRemoveSet = removeEditedSet(middleCard.key, middleCard.sets[0]!.key)(sandwich);

    expect(mergedOnRemoveSet.exercises).toHaveLength(1);
    expect(mergedOnRemoveSet.exercises[0]!.sets).toHaveLength(3);
  });
});

describe("draftReviewOf", () => {
  it("preserves partial edits, missing fields, unmatched exercises and skipped exercises across a reopen", () => {
    const initial = draftOf(
      [
        detected(0, {
          exerciseId: bench.id,
          sets: [{ kind: "working", load: 80, reps: 8, rir: 1.5 }],
        }),
        detected(1, {
          garminCategory: UNKNOWN_GARMIN_CATEGORY,
          garminExerciseName: null,
          exerciseId: null,
          sets: [
            { kind: "working", load: 0, reps: 10, rir: null },
            { kind: "warmUp", load: 20, reps: 1, rir: null },
          ],
        }),
      ],
      [
        DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
        DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 1 }),
        DraftIssue.cases.MissingReps.make({ position: 1, setNumber: 2 }),
        DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: squat.id }),
      ],
    );

    const opened = editOfDraft(initial, catalog);
    const second = opened.exercises[1]!;
    const partial = changeEditedSet(second.key, second.sets[0]!.key, { load: "42,5" })(opened);
    const saved = draftReviewOf(partial, [squat.id]);

    expect(saved).toStrictEqual({
      detectedExercises: [
        {
          position: 0,
          garminCategory: "ROW",
          garminExerciseName: "CHEST_SUPPORTED_ROW",
          exerciseId: bench.id,
          sets: [{ kind: "working", load: 80, reps: 8, rir: 1.5 }],
        },
        {
          position: 1,
          garminCategory: null,
          garminExerciseName: null,
          exerciseId: null,
          sets: [
            { kind: "working", load: 42.5, reps: 10, rir: null },
            { kind: "warmUp", load: 20, reps: 1, rir: null },
          ],
        },
      ],
      issues: [
        DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
        DraftIssue.cases.MissingReps.make({ position: 1, setNumber: 2 }),
        DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: squat.id }),
      ],
    });

    const reopened = editOfDraft(draftOf(saved.detectedExercises, saved.issues), catalog);

    expect(reopened.exercises[0]?.flagged).toBe(false);
    expect(reopened.exercises[1]?.flagged).toBe(true);
    expect(reopened.exercises[1]?.sets).toMatchObject([
      { load: "42,5", reps: "10" },
      { load: "20", reps: "", warmUp: true },
    ]);
  });
});
