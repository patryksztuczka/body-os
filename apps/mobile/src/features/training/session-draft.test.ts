import { Day } from "@body-os/domain/telemetry/day";
import { StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { PreviousPerformance } from "@body-os/domain/training/training-load";
import { DateTime, Option, Schema } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  addExercise,
  addSet,
  adHocSession,
  adjustRestTimer,
  changeSet,
  clearRestTimer,
  confirmFilledSets,
  confirmSet,
  doneSetCount,
  moveExercise,
  newStrengthSessionFrom,
  removeExercise,
  removeSet,
  SessionDraft,
  sessionFromPlannedWorkout,
  sessionFromTemplate,
  setPerceivedExertion,
  setSessionNote,
  startRestTimer,
  suggestionFor,
  unconfirmedFilledSetCount,
} from "./session-draft.ts";
import {
  bench,
  catalog,
  plannedWorkoutOf,
  row,
  squat,
  templateOf,
} from "./testing/training-in-memory.ts";

const startedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const endedAt = DateTime.makeUnsafe("2026-12-06T08:10:00.000Z");

const today = Day.make("2026-12-06");

const upper = templateOf("00000000-0000-4000-9000-000000000001", {
  name: TemplateName.make("Góra A"),
  exercises: [
    TemplateExercise.make({
      exerciseId: bench.id,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 8,
      targetRir: 2,
    }),
    TemplateExercise.make({
      exerciseId: row.id,
      targetSets: 2,
      targetRepsMin: 8,
      targetRepsMax: 12,
      targetRir: null,
    }),
  ],
});

const benchBefore = new PreviousPerformance({
  exerciseId: bench.id,
  strengthSessionId: StrengthSessionId.make("00000000-0000-4000-a000-000000000001"),
  day: Day.make("2026-12-02"),
  sets: [
    { kind: "working", load: 80, reps: 8, rir: 2 },
    { kind: "working", load: 82.5, reps: 6, rir: 1 },
  ],
  topE1rm: 102,
});

const keysOf = (draft: SessionDraft, exerciseIndex: number) =>
  draft.exercises[exerciseIndex]?.sets.map((set) => set.key) ?? [];

const suggestionAt = (
  draft: SessionDraft,
  exerciseIndex: number,
  setIndex: number,
  previous: Option.Option<PreviousPerformance>,
) => {
  const exercise = draft.exercises[exerciseIndex]!;

  return suggestionFor(previous, exercise, exercise.sets[setIndex]!);
};

const pushDay = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
  title: "Góra ciężko",
  templateId: upper.id,
  exercises: [
    {
      ...TemplateExercise.make({
        exerciseId: bench.id,
        targetSets: 3,
        targetRepsMin: 6,
        targetRepsMax: 8,
        targetRir: 2,
        restSeconds: 150,
        warmUpSets: 2,
      }),
      suggestedLoadKg: 82.5,
    },
    {
      ...TemplateExercise.make({
        exerciseId: row.id,
        targetSets: 2,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetRir: null,
      }),
      suggestedLoadKg: null,
    },
  ],
});

const confirmed = (draft: Option.Option<SessionDraft>) =>
  Option.getOrThrowWith(draft, () => new globalThis.Error("the set was refused"));

describe("sessionFromTemplate", () => {
  it("plans every target Set of the Template with its target RIR", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);

    expect(draft.templateId).toStrictEqual(Option.some(upper.id));
    expect(draft.exercises.map((exercise) => [exercise.name, exercise.sets.length])).toStrictEqual([
      ["Wyciskanie sztangi na ławce płaskiej", 3],
      ["Wiosłowanie sztangą", 2],
    ]);
    expect(draft.exercises[0]?.sets.map((set) => set.rir)).toStrictEqual([
      Option.some(2),
      Option.some(2),
      Option.some(2),
    ]);
    expect(draft.exercises[1]?.sets[0]?.rir).toStrictEqual(Option.none());
    expect(
      new Set(draft.exercises.flatMap((exercise) => exercise.sets.map((set) => set.key))).size,
    ).toBe(5);
  });
});

describe("confirmSet", () => {
  it("takes the Previous Performance of the same Set when the fields are empty", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [, second] = keysOf(draft, 0);

    const next = confirmed(
      confirmSet(draft, 0, second!, suggestionAt(draft, 0, 1, Option.some(benchBefore))),
    );

    expect(next.exercises[0]?.sets[1]).toMatchObject({ load: "82,5", reps: "6", done: true });
    expect(doneSetCount(next)).toBe(1);
  });

  it("refuses a Set with no Load or reps and nothing to suggest", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [first] = keysOf(draft, 1);

    expect(Option.isNone(confirmSet(draft, 1, first!, Option.none()))).toBe(true);
  });

  it("refuses reps that are not a whole number and a Load above 1000 kg", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [first, second] = keysOf(draft, 0);

    const typed = changeSet(changeSet(draft, 0, first!, { load: "80", reps: "7,5" }), 0, second!, {
      load: "1200",
      reps: "5",
    });

    expect(Option.isNone(confirmSet(typed, 0, first!, Option.none()))).toBe(true);
    expect(Option.isNone(confirmSet(typed, 0, second!, Option.none()))).toBe(true);
  });

  it("takes back a confirmed Set on a second tap", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [first] = keysOf(draft, 0);
    const typed = changeSet(draft, 0, first!, { load: "80", reps: "8" });
    const done = confirmed(confirmSet(typed, 0, first!, Option.none()));

    expect(confirmed(confirmSet(done, 0, first!, Option.none())).exercises[0]?.sets[0]?.done).toBe(
      false,
    );
  });
});

describe("changeSet", () => {
  const draft = sessionFromTemplate(upper, catalog, startedAt);
  const [first] = keysOf(draft, 0);

  const done = confirmed(
    confirmSet(changeSet(draft, 0, first!, { load: "80", reps: "8" }), 0, first!, Option.none()),
  );

  it.each([{ load: "82,5" }, { reps: "7" }, { rir: Option.some(1) }, { warmUp: true }])(
    "keeps a Set confirmed after the valid change %o",
    (change) => {
      expect(changeSet(done, 0, first!, change).exercises[0]?.sets[0]).toMatchObject({
        ...change,
        done: true,
      });
    },
  );

  it.each([{ load: "" }, { reps: "" }, { reps: "0" }, { load: "1200" }, { load: "8o" }])(
    "asks to confirm again after the invalid change %o",
    (change) => {
      expect(changeSet(done, 0, first!, change).exercises[0]?.sets[0]?.done).toBe(false);
    },
  );

  it("does not confirm a Set that was not confirmed", () => {
    const typed = changeSet(draft, 0, first!, { load: "80", reps: "8" });

    expect(typed.exercises[0]?.sets[0]?.done).toBe(false);
  });
});

describe("suggestionFor", () => {
  const previous = Option.some(
    new PreviousPerformance({
      exerciseId: bench.id,
      strengthSessionId: benchBefore.strengthSessionId,
      day: benchBefore.day,
      topE1rm: benchBefore.topE1rm,
      sets: [{ kind: "warmUp", load: 40, reps: 10, rir: null }, ...benchBefore.sets],
    }),
  );

  it("pairs Working Sets with Working Sets however many Warm-up Sets come first", () => {
    const draft = sessionFromPlannedWorkout(pushDay, catalog, startedAt);

    expect([0, 1, 2, 3, 4].map((set) => suggestionAt(draft, 0, set, previous))).toStrictEqual([
      Option.some({ load: 40, reps: 10 }),
      Option.some({ load: 40, reps: 10 }),
      Option.some({ load: 80, reps: 8 }),
      Option.some({ load: 82.5, reps: 6 }),
      Option.some({ load: 82.5, reps: 6 }),
    ]);
  });

  it("falls back to the suggested Load and the lowest target reps for a Working Set only", () => {
    const draft = sessionFromPlannedWorkout(pushDay, catalog, startedAt);

    expect(suggestionAt(draft, 0, 0, Option.none())).toStrictEqual(Option.none());
    expect(suggestionAt(draft, 0, 2, Option.none())).toStrictEqual(
      Option.some({ load: 82.5, reps: 6 }),
    );
    expect(suggestionAt(draft, 1, 0, Option.none())).toStrictEqual(Option.none());
  });

  it("suggests no working Load for a Warm-up Set", () => {
    const draft = sessionFromPlannedWorkout(pushDay, catalog, startedAt);

    expect(suggestionAt(draft, 0, 0, Option.some(benchBefore))).toStrictEqual(Option.none());
  });
});

describe("sessionFromPlannedWorkout", () => {
  it("lays out the Warm-up Sets, then the Working Sets at the suggested Load", () => {
    const draft = sessionFromPlannedWorkout(pushDay, catalog, startedAt);

    expect(draft).toMatchObject({
      plannedWorkoutId: Option.some(pushDay.id),
      templateId: Option.some(upper.id),
      title: Option.some("Góra ciężko"),
    });
    expect(draft.exercises[0]).toMatchObject({
      targetRepsMin: Option.some(6),
      targetRepsMax: Option.some(8),
      restSeconds: Option.some(150),
      suggestedLoadKg: Option.some(82.5),
      warmUpSets: 2,
    });
    expect(draft.exercises[0]?.sets.map(({ warmUp, load }) => [warmUp, load])).toStrictEqual([
      [true, ""],
      [true, ""],
      [false, "82,5"],
      [false, "82,5"],
      [false, "82,5"],
    ]);
    expect(draft.exercises[1]?.sets.map(({ load }) => load)).toStrictEqual(["", ""]);
    expect(draft.nextKey).toBe(7);
  });

  it("logs the Planned Workout, the note and the Perceived Exertion with the Sets", () => {
    const draft = sessionFromPlannedWorkout(pushDay, catalog, startedAt);
    const [, , working] = keysOf(draft, 0);

    const done = confirmed(
      confirmSet(draft, 0, working!, suggestionAt(draft, 0, 2, Option.none())),
    );

    const rated = setPerceivedExertion(setSessionNote(done, "  Bark w porządku "), Option.some(8));

    expect(newStrengthSessionFrom(rated, today, endedAt)).toStrictEqual(
      Option.some({
        day: today,
        startedAt,
        endedAt,
        templateId: upper.id,
        plannedWorkoutId: pushDay.id,
        perceivedExertion: 8,
        note: "Bark w porządku",
        exercises: [
          { exerciseId: bench.id, sets: [{ kind: "working", load: 82.5, reps: 6, rir: 2 }] },
        ],
      }),
    );
  });
});

describe("the rest of the draft", () => {
  const names = (draft: SessionDraft) => draft.exercises.map(({ name }) => name);

  const three = [bench, squat, row].reduce(addExercise, adHocSession(startedAt));

  it("moves an Exercise up or down and ignores a place that does not exist", () => {
    expect(names(moveExercise(three, 0, 2))).toStrictEqual([squat.name, row.name, bench.name]);
    expect(names(moveExercise(three, 2, 0))).toStrictEqual([row.name, bench.name, squat.name]);
    expect(moveExercise(three, 0, 3)).toBe(three);
    expect(moveExercise(three, -1, 0)).toBe(three);
  });

  it("removes one Exercise with its Sets", () => {
    expect(names(removeExercise(three, 1))).toStrictEqual([bench.name, row.name]);
  });

  it("starts, adjusts and clears the rest timer", () => {
    const resting = startRestTimer(three, 90, 1_000_000);

    expect(resting.restTimerEndsAt).toStrictEqual(Option.some(1_090_000));
    expect(adjustRestTimer(resting, 15).restTimerEndsAt).toStrictEqual(Option.some(1_105_000));
    expect(adjustRestTimer(three, 15).restTimerEndsAt).toStrictEqual(Option.none());
    expect(clearRestTimer(resting).restTimerEndsAt).toStrictEqual(Option.none());
  });

  it("cuts a note at the length the api takes", () => {
    expect(setSessionNote(three, "a".repeat(1200)).note).toHaveLength(1000);
  });

  it("counts the Sets filled in but not confirmed", () => {
    const [benchSet] = keysOf(three, 0);
    const [squatSet] = keysOf(three, 1);

    const filled = changeSet(
      changeSet(three, 0, benchSet!, { load: "80", reps: "8" }),
      1,
      squatSet!,
      { load: "100" },
    );

    expect(unconfirmedFilledSetCount(filled)).toBe(1);
    expect(
      unconfirmedFilledSetCount(confirmed(confirmSet(filled, 0, benchSet!, Option.none()))),
    ).toBe(0);
  });

  it("confirms every Set filled in and leaves the others open", () => {
    const [benchSet] = keysOf(three, 0);
    const [squatSet] = keysOf(three, 1);

    const filled = changeSet(
      changeSet(three, 0, benchSet!, { load: "80", reps: "8" }),
      1,
      squatSet!,
      { load: "100" },
    );

    const draft = confirmFilledSets(filled);

    expect(draft.exercises[0]?.sets[0]?.done).toBe(true);
    expect(draft.exercises[1]?.sets[0]?.done).toBe(false);
    expect(doneSetCount(draft)).toBe(1);
  });

  it("comes back the same from JSON", () => {
    const codec = Schema.fromJsonString(SessionDraft);

    const draft = setPerceivedExertion(
      startRestTimer(sessionFromPlannedWorkout(pushDay, catalog, startedAt), 90, 1_000_000),
      Option.some(7),
    );

    expect(Schema.decodeSync(codec)(Schema.encodeSync(codec)(draft))).toStrictEqual(draft);
  });
});

describe("addSet and removeSet", () => {
  it("copies the last Set's Load, reps and RIR into a new Set", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [, , third] = keysOf(draft, 0);
    const added = addSet(changeSet(draft, 0, third!, { load: "80", reps: "8" }), 0);

    expect(added.exercises[0]?.sets.at(-1)).toMatchObject({
      load: "80",
      reps: "8",
      rir: Option.some(2),
      done: false,
      warmUp: false,
    });
    expect(new Set(keysOf(added, 0)).size).toBe(4);
  });

  it("drops an Exercise when its last Set is removed", () => {
    const draft = addExercise(adHocSession(startedAt), squat);
    const [only] = keysOf(draft, 0);

    expect(removeSet(draft, 0, only!).exercises).toStrictEqual([]);
  });
});

describe("newStrengthSessionFrom", () => {
  it("logs only the confirmed Sets, a warm-up as warmUp, with the Template and the times", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [first, second] = keysOf(draft, 0);

    const warmedUp = changeSet(draft, 0, first!, {
      load: "40",
      reps: "10",
      warmUp: true,
      rir: Option.none(),
    });

    const done = confirmed(
      confirmSet(
        confirmed(confirmSet(warmedUp, 0, first!, Option.none())),
        0,
        second!,
        suggestionAt(warmedUp, 0, 1, Option.some(benchBefore)),
      ),
    );

    expect(newStrengthSessionFrom(done, today, endedAt)).toStrictEqual(
      Option.some({
        day: today,
        startedAt,
        endedAt,
        templateId: upper.id,
        exercises: [
          {
            exerciseId: bench.id,
            sets: [
              { kind: "warmUp", load: 40, reps: 10 },
              { kind: "working", load: 80, reps: 8, rir: 2 },
            ],
          },
        ],
      }),
    );
  });

  it("has nothing to log before a Set is confirmed", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);

    expect(Option.isNone(newStrengthSessionFrom(draft, today, endedAt))).toBe(true);
  });
});
