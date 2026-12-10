import { Day } from "@body-os/domain/telemetry/day";
import { StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { PreviousPerformance } from "@body-os/domain/training/training-load";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  addExercise,
  addSet,
  adHocSession,
  changeSet,
  confirmSet,
  doneSetCount,
  newStrengthSessionFrom,
  removeSet,
  sessionFromTemplate,
  suggestionFor,
} from "./session-draft.ts";
import type { SessionDraft } from "./session-draft.ts";
import { bench, catalog, row, squat, templateOf } from "./testing/training-in-memory.ts";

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
      confirmSet(draft, 0, second!, suggestionFor(Option.some(benchBefore), 1)),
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

  it("takes back a confirmed Set on a second tap, and a new Load asks for a new confirmation", () => {
    const draft = sessionFromTemplate(upper, catalog, startedAt);
    const [first] = keysOf(draft, 0);
    const typed = changeSet(draft, 0, first!, { load: "80", reps: "8" });
    const done = confirmed(confirmSet(typed, 0, first!, Option.none()));

    expect(confirmed(confirmSet(done, 0, first!, Option.none())).exercises[0]?.sets[0]?.done).toBe(
      false,
    );
    expect(changeSet(done, 0, first!, { rir: Option.some(1) }).exercises[0]?.sets[0]?.done).toBe(
      true,
    );
    expect(changeSet(done, 0, first!, { load: "85" }).exercises[0]?.sets[0]?.done).toBe(false);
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
        suggestionFor(Option.some(benchBefore), 0),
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
