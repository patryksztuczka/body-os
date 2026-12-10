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
  editedExercisesOf,
  editOfDraft,
  editOfSession,
  exerciseIssueCount,
  matchEditedExercise,
  rememberedAliasesOf,
  rememberWatchName,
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
});

describe("matchEditedExercise", () => {
  it("matches every Exercise with the same watch name and remembers the name once", () => {
    const matched = matchEditedExercise(keyOf(twoRows, 0), row)(twoRows);

    expect(matched.exercises.map(({ exercise }) => Option.getOrThrow(exercise).id)).toStrictEqual([
      row.id,
      row.id,
    ]);
    expect(rememberedAliasesOf(matched)).toStrictEqual([
      {
        garminCategory: "ROW",
        garminExerciseName: "CHEST_SUPPORTED_ROW",
        exerciseId: row.id,
      },
    ]);
  });

  it("fills a missing Load with 0 for a bodyweight Exercise", () => {
    const matched = matchEditedExercise(keyOf(twoRows, 0), pullUp)(twoRows);

    expect(Option.getOrThrow(editedExercisesOf(matched))).toMatchObject([
      { sets: [{ load: 0, reps: 8 }] },
      { sets: [{ load: 0, reps: 8 }] },
    ]);
  });

  it("remembers nothing when asked not to, or when the watch did not know the Exercise", () => {
    const one = editOfDraft(draftOf([detected(0)], []), catalog);
    const matched = matchEditedExercise(keyOf(one, 0), row)(one);

    const unknown = editOfDraft(
      draftOf([detected(0, { garminCategory: UNKNOWN_GARMIN_CATEGORY })], []),
      catalog,
    );

    expect(rememberedAliasesOf(rememberWatchName(keyOf(one, 0), false)(matched))).toStrictEqual([]);
    expect(rememberedAliasesOf(matchEditedExercise(keyOf(unknown, 0), row)(unknown))).toStrictEqual(
      [],
    );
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
});
