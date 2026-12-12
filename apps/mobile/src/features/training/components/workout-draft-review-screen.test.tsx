import { Day } from "@body-os/domain/telemetry/day";
import { GarminCategory, GarminExerciseName } from "@body-os/domain/training/exercise";
import { PlannedWorkoutId, WorkoutTitle } from "@body-os/domain/training/planned-workout";
import type { LoggedSet } from "@body-os/domain/training/set";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import type { DetectedExercise } from "@body-os/domain/training/strength-session";
import { WorkoutDraftNotFoundError } from "@body-os/domain/training/training.errors";
import { screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { recordingAlerts } from "../../../test/alerts.ts";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { recordingHaptics, renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import {
  bench,
  row,
  squat,
  strengthSessionOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const ID = "training-draft-review";

const working = (load: number, reps: number): LoggedSet => ({
  kind: "working",
  load,
  reps,
  rir: null,
});

const benchOnWatch: DetectedExercise = {
  position: 0,
  garminCategory: GarminCategory.make("BENCH_PRESS"),
  garminExerciseName: GarminExerciseName.make("BARBELL_BENCH_PRESS"),
  exerciseId: bench.id,
  sets: [working(80, 8), working(80, 8), working(80, 7)],
};

const rowOnWatch: DetectedExercise = {
  position: 1,
  garminCategory: GarminCategory.make("ROW"),
  garminExerciseName: GarminExerciseName.make("CHEST_SUPPORTED_ROW"),
  exerciseId: null,
  sets: [working(60, 10), working(0, 1)],
};

const draft = strengthSessionOf("00000000-0000-4000-a000-000000000031", {
  day: Day.make("2026-12-05"),
  exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
  status: "draft",
  source: "garmin",
  titleSnapshot: WorkoutTitle.make("Góra A"),
  plannedWorkoutId: PlannedWorkoutId.make("00000000-0000-4000-b000-000000000001"),
  perceivedExertion: 7,
  draftReview: {
    detectedExercises: [benchOnWatch, rowOnWatch],
    issues: [
      DraftIssue.cases.UnmatchedExercise.make({ position: 1 }),
      DraftIssue.cases.MissingLoad.make({ position: 1, setNumber: 2 }),
      DraftIssue.cases.MissingReps.make({ position: 1, setNumber: 2 }),
      DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: squat.id }),
    ],
  },
});

const open = async (memory: Pick<ReturnType<typeof trainingInMemory>, "training">) => {
  const { felt, haptics } = recordingHaptics();

  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training), haptics);
  await tap("training-drafts-inbox");
  await screen.findByTestId(`${ID}-title`);

  return felt;
};

const matchRow = async () => {
  await tap(`${ID}-exercise-2-pick`);
  expect(screen.getByText("Wybierz ćwiczenie", { selector: "[role=heading]" })).toBeTruthy();
  await tap(`training-picker-${row.id}`);
};

describe("WorkoutDraftReviewScreen", () => {
  it("puts what needs attention first and keeps the matched Exercises folded", async () => {
    await open(trainingInMemory({ drafts: [draft] }));

    expect(textOf(`${ID}-title`)).toBe("Z planu: Góra A");
    expect(textOf(`${ID}-source`)).toBe("Z zegarka Garmin");
    expect(textOf(`${ID}-issues`)).toBe("4 rzeczy do sprawdzenia");

    const attention = within(screen.getByTestId(`${ID}-attention`));

    expect(attention.getByTestId(`${ID}-exercise-2-watch-name`).textContent).toBe(
      "Zegarek zapisał: Chest Supported Row",
    );
    expect(attention.getByTestId(`${ID}-exercise-2-set-2-load`)).toHaveProperty("value", "");
    expect(attention.getByTestId(`${ID}-skipped-${squat.id}`)).toBeTruthy();

    expect(textOf(`${ID}-exercise-1-summary`)).toBe("3 serie · 80 kg × 8, 8, 7");
    expect(screen.queryByTestId(`${ID}-exercise-1-set-1`)).toBeNull();
    expect(screen.getByTestId(`${ID}-rpe-7`).getAttribute("aria-checked")).toBe("true");
  });

  it("refuses a draft with an unmatched Exercise or an empty field", async () => {
    const memory = trainingInMemory({ drafts: [draft] });
    const felt = await open(memory);

    await tap(`${ID}-confirm`);
    expect(textOf(`${ID}-notice`)).toBe(
      "Wybierz ćwiczenia i uzupełnij zaznaczone pola, zanim zatwierdzisz trening.",
    );
    expect(felt.at(-1)).toBe("failure");

    await matchRow();
    await tap(`${ID}-confirm`);
    expect(memory.confirmed).toStrictEqual([]);
  });

  it("confirms the corrected draft without a remember switch and shows the progress", async () => {
    const memory = trainingInMemory({
      drafts: [draft],
      progress: [
        {
          exerciseId: bench.id,
          e1rm: 101.3,
          previousE1rm: 98.8,
          e1rmDeltaKg: 2.5,
          nextLoadKg: 82.5,
        },
        { exerciseId: row.id, e1rm: 80, previousE1rm: null, e1rmDeltaKg: null, nextLoadKg: null },
      ],
      stalePlannedWorkouts: 2,
    });

    const felt = await open(memory);

    expect(screen.queryByTestId(`${ID}-exercise-2-remember`)).toBeNull();
    await matchRow();
    expect(screen.queryByTestId(`${ID}-exercise-2-remember`)).toBeNull();
    expect(textOf(`${ID}-exercise-2-name`)).toBe(row.name);
    type(`${ID}-exercise-2-set-2-load`, "62,5");
    type(`${ID}-exercise-2-set-2-reps`, "8");
    await tap(`${ID}-skipped-${squat.id}-ignore`);
    expect(screen.getByTestId(`${ID}-ready`)).toBeTruthy();

    await tap(`${ID}-exercise-1-toggle`);
    await tap(`${ID}-exercise-1-set-1-more`);
    await tap(`${ID}-exercise-1-set-1-warm-up`);
    await tap(`${ID}-rpe-8`);
    type(`${ID}-note`, "Ciasno na siłowni");
    await tap(`${ID}-confirm`);

    expect(memory.confirmed).toStrictEqual([
      {
        id: draft.id,
        exercises: [
          {
            exerciseId: bench.id,
            sets: [
              { kind: "warmUp", load: 80, reps: 8 },
              { kind: "working", load: 80, reps: 8 },
              { kind: "working", load: 80, reps: 7 },
            ],
          },
          {
            exerciseId: row.id,
            sets: [
              { kind: "working", load: 60, reps: 10 },
              { kind: "working", load: 62.5, reps: 8 },
            ],
          },
        ],
        perceivedExertion: 8,
        note: "Ciasno na siłowni",
      },
    ]);
    expect(felt.at(-1)).toBe("success");

    expect(await screen.findByTestId("training-confirmation")).toBeTruthy();
    expect(textOf(`training-confirmation-${bench.id}-e1rm`)).toBe("101,3 kg");
    expect(textOf(`training-confirmation-${bench.id}-delta`)).toBe("+2,5 kg");
    expect(textOf(`training-confirmation-${bench.id}-next`)).toBe("Następnym razem: 82,5 kg");
    expect(textOf(`training-confirmation-${row.id}-delta`)).toBe("pierwszy wynik");
    expect(textOf("training-confirmation-planned")).toBe(
      "Zaktualizowano ciężary w 2 zaplanowanych treningach.",
    );

    await tap("training-confirmation-done");
    await waitFor(() => expect(screen.queryByTestId("training-confirmation")).toBeNull());
    expect(screen.queryByTestId("training-drafts-inbox")).toBeNull();
  });

  it("clears the Perceived Exertion and removes a Set before confirming", async () => {
    const memory = trainingInMemory({ drafts: [draft] });

    await open(memory);
    await matchRow();
    await tap(`${ID}-exercise-2-set-2-more`);
    await tap(`${ID}-exercise-2-set-2-remove`);
    await tap(`${ID}-rpe-7`);
    await tap(`${ID}-confirm`);

    expect(memory.confirmed).toMatchObject([{ perceivedExertion: null }]);
    expect(memory.confirmed[0]?.rememberAliases).toBeUndefined();
  });

  it("merges consecutive matching Exercises into one expanded card and reassigns a single Set", async () => {
    const memory = trainingInMemory({ drafts: [draft] });

    await open(memory);
    await tap(`${ID}-exercise-2-pick`);
    await tap(`training-picker-${bench.id}`);

    expect(screen.queryByTestId(`${ID}-exercise-2`)).toBeNull();
    expect(textOf(`${ID}-exercise-1-name`)).toBe(bench.name);
    expect(screen.getByTestId(`${ID}-exercise-1-set-5-load`)).toBeTruthy();

    type(`${ID}-exercise-1-set-5-load`, "62,5");
    type(`${ID}-exercise-1-set-5-reps`, "8");

    await tap(`${ID}-exercise-1-set-5-more`);
    await tap(`${ID}-exercise-1-set-5-reassign`);
    expect(
      screen.getByText("Przypisz serię do ćwiczenia", { selector: "[role=heading]" }),
    ).toBeTruthy();
    await tap(`training-picker-${row.id}`);

    expect(textOf(`${ID}-exercise-1-name`)).toBe(bench.name);
    expect(textOf(`${ID}-exercise-2-name`)).toBe(row.name);
    expect(screen.getByTestId(`${ID}-exercise-2-set-1-load`)).toHaveProperty("value", "62,5");

    await tap(`${ID}-confirm`);

    expect(memory.confirmed).toMatchObject([
      {
        exercises: [
          {
            exerciseId: bench.id,
            sets: [
              { kind: "working", load: 80, reps: 8 },
              { kind: "working", load: 80, reps: 8 },
              { kind: "working", load: 80, reps: 7 },
              { kind: "working", load: 60, reps: 10 },
            ],
          },
          {
            exerciseId: row.id,
            sets: [{ kind: "working", load: 62.5, reps: 8 }],
          },
        ],
      },
    ]);
  });

  it("adds a skipped planned Exercise and leaves out a detected one", async () => {
    const memory = trainingInMemory({ drafts: [draft] });

    await open(memory);
    await tap(`${ID}-exercise-2-remove`);
    await tap(`${ID}-exercise-2-remove-confirm`);
    await tap(`${ID}-skipped-${squat.id}-add`);
    expect(screen.queryByTestId(`${ID}-attention`)).toBeNull();
    type(`${ID}-exercise-2-set-1-load`, "100");
    type(`${ID}-exercise-2-set-1-reps`, "5");
    await tap(`${ID}-confirm`);

    expect(memory.confirmed).toMatchObject([
      {
        exercises: [
          { exerciseId: bench.id },
          { exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] },
        ],
      },
    ]);
  });

  it("discards the draft only after a question", async () => {
    const memory = trainingInMemory({ drafts: [draft] });

    await open(memory);
    await tap(`${ID}-discard`);
    await tap(`${ID}-discard-cancel`);
    expect(memory.removedSessions).toStrictEqual([]);

    await tap(`${ID}-discard`);
    await tap(`${ID}-discard-confirm`);
    expect(memory.removedSessions).toStrictEqual([draft.id]);
    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(screen.queryByTestId("training-drafts-inbox")).toBeNull();
  });

  it("asks before Back drops the corrections, but not before they are made", async () => {
    const memory = trainingInMemory({ drafts: [draft] });
    const alerts = recordingAlerts();

    await open(memory);
    await tap(`${ID}-back`);
    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(alerts.titles()).toStrictEqual([]);

    await tap("training-drafts-inbox");
    await tap(`${ID}-skipped-${squat.id}-ignore`);
    await tap(`${ID}-back`);
    await alerts.press("Edytuj dalej");
    expect(screen.getByTestId(`${ID}-title`)).toBeTruthy();

    await tap(`${ID}-back`);
    await alerts.press("Odrzuć zmiany");
    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(alerts.titles()).toStrictEqual(["Odrzucić zmiany?", "Odrzucić zmiany?"]);
  });

  it("leaves a corrected draft without another question once it is discarded", async () => {
    const memory = trainingInMemory({ drafts: [draft] });
    const alerts = recordingAlerts();

    await open(memory);
    await tap(`${ID}-rpe-3`);
    await tap(`${ID}-discard`);
    await tap(`${ID}-discard-confirm`);
    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(memory.removedSessions).toStrictEqual([draft.id]);
    expect(alerts.titles()).toStrictEqual([]);
  });

  it("keeps the corrections when the draft is gone from the server", async () => {
    await open({
      training: {
        ...trainingInMemory({ drafts: [draft] }).training,
        confirmWorkoutDraft: ({ id }) => Effect.fail(new WorkoutDraftNotFoundError({ id })),
      },
    });
    await matchRow();
    type(`${ID}-exercise-2-set-2-load`, "62,5");
    type(`${ID}-exercise-2-set-2-reps`, "8");
    await tap(`${ID}-confirm`);

    expect(textOf(`${ID}-notice`)).toBe("Nie udało się zapisać: tego szkicu już nie ma.");
    expect(screen.getByTestId(`${ID}-exercise-2-set-2-load`)).toHaveProperty("value", "62,5");
  });

  it("saves partial progress for later without requiring every field, and reopens with it", async () => {
    const memory = trainingInMemory({ drafts: [draft] });
    const alerts = recordingAlerts();
    const felt = await open(memory);

    expect(textOf(`${ID}-exercise-2-pick`)).toBe("Wybierz");
    await matchRow();
    expect(textOf(`${ID}-exercise-2-pick`)).toBe("Zmień");
    type(`${ID}-exercise-2-set-2-load`, "62,5");
    await tap(`${ID}-skipped-${squat.id}-ignore`);
    await tap(`${ID}-rpe-6`);
    type(`${ID}-note`, "Dokończę później");
    await tap(`${ID}-save-draft`);

    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(felt.at(-1)).toBe("success");
    expect(alerts.titles()).toStrictEqual([]);
    expect(memory.confirmed).toStrictEqual([]);
    expect(memory.savedDrafts).toHaveLength(1);
    expect(memory.savedDrafts[0]).toMatchObject({
      id: draft.id,
      perceivedExertion: 6,
      note: "Dokończę później",
      draftReview: {
        issues: [DraftIssue.cases.MissingReps.make({ position: 1, setNumber: 2 })],
      },
    });

    await tap("training-drafts-inbox");
    await screen.findByTestId(`${ID}-title`);
    expect(textOf(`${ID}-issues`)).toBe("1 rzecz do sprawdzenia");
    expect(screen.getByTestId(`${ID}-exercise-2-set-2-load`)).toHaveProperty("value", "62,5");
    expect(screen.getByTestId(`${ID}-exercise-2-set-2-reps`)).toHaveProperty("value", "");
    expect(screen.queryByTestId(`${ID}-skipped-${squat.id}`)).toBeNull();
  });

  it("switches between queued drafts with the queue pills and asks before dropping unsaved edits", async () => {
    const olderReady = strengthSessionOf("00000000-0000-4000-a000-000000000032", {
      day: Day.make("2026-12-03"),
      exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Nogi"),
      draftReview: { detectedExercises: [benchOnWatch], issues: [] },
    });

    const alerts = recordingAlerts();

    await open(trainingInMemory({ drafts: [olderReady, draft] }));

    expect(textOf(`${ID}-title`)).toBe("Z planu: Góra A");
    expect(
      screen.getByTestId(`training-draft-queue-${draft.id}`).getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      screen.getByTestId(`training-draft-queue-${olderReady.id}`).getAttribute("aria-selected"),
    ).toBe("false");

    await tap(`training-draft-queue-${olderReady.id}`);
    expect(textOf(`${ID}-title`)).toBe("Nogi");
    expect(alerts.titles()).toStrictEqual([]);
    expect(
      screen.getByTestId(`training-draft-queue-${olderReady.id}`).getAttribute("aria-selected"),
    ).toBe("true");

    await tap(`${ID}-rpe-9`);
    await tap(`training-draft-queue-${draft.id}`);
    expect(alerts.titles()).toStrictEqual(["Odrzucić zmiany?"]);
    await alerts.press("Edytuj dalej");
    expect(textOf(`${ID}-title`)).toBe("Nogi");
    expect(screen.getByTestId(`${ID}-rpe-9`).getAttribute("aria-checked")).toBe("true");

    await tap(`training-draft-queue-${draft.id}`);
    await alerts.press("Odrzuć zmiany");
    expect(textOf(`${ID}-title`)).toBe("Z planu: Góra A");
  });

  it("advances to the next draft from the confirmation summary and finishes on the last draft", async () => {
    const newerReady = strengthSessionOf("00000000-0000-4000-a000-000000000033", {
      day: Day.make("2026-12-06"),
      exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Góra A"),
      draftReview: { detectedExercises: [benchOnWatch], issues: [] },
    });

    const olderReady = strengthSessionOf("00000000-0000-4000-a000-000000000034", {
      day: Day.make("2026-12-04"),
      exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Nogi"),
      draftReview: { detectedExercises: [benchOnWatch], issues: [] },
    });

    const memory = trainingInMemory({ drafts: [olderReady, newerReady] });

    await open(memory);
    expect(textOf(`${ID}-title`)).toBe("Góra A");
    await tap(`${ID}-confirm`);

    expect(await screen.findByTestId("training-confirmation")).toBeTruthy();
    expect(textOf("training-confirmation-next-draft")).toBe("Następny szkic (został 1)");
    expect(screen.getByTestId("training-confirmation-done")).toBeTruthy();

    await tap("training-confirmation-next-draft");
    expect((await screen.findByTestId(`${ID}-title`)).textContent).toBe("Nogi");
    expect(screen.queryByTestId("training-draft-queue")).toBeNull();

    await tap(`${ID}-confirm`);
    expect(await screen.findByTestId("training-confirmation")).toBeTruthy();
    expect(screen.queryByTestId("training-confirmation-next-draft")).toBeNull();

    await tap("training-confirmation-done");
    await waitFor(() => expect(screen.queryByTestId("training-confirmation")).toBeNull());
    expect(screen.queryByTestId("training-drafts-inbox")).toBeNull();
    expect(memory.confirmed.map(({ id }) => id)).toStrictEqual([newerReady.id, olderReady.id]);
  });

  it("advances to the next draft on discard without firing unsaved alert and goes back on the last draft", async () => {
    const newerReady = strengthSessionOf("00000000-0000-4000-a000-000000000035", {
      day: Day.make("2026-12-06"),
      exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Góra A"),
      draftReview: { detectedExercises: [benchOnWatch], issues: [] },
    });

    const olderReady = strengthSessionOf("00000000-0000-4000-a000-000000000036", {
      day: Day.make("2026-12-04"),
      exercises: [{ exerciseId: bench.id, sets: benchOnWatch.sets }],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Nogi"),
      draftReview: { detectedExercises: [benchOnWatch], issues: [] },
    });

    const memory = trainingInMemory({ drafts: [olderReady, newerReady] });
    const alerts = recordingAlerts();

    await open(memory);
    expect(textOf(`${ID}-title`)).toBe("Góra A");
    await tap(`${ID}-rpe-4`);
    await tap(`${ID}-discard`);
    await tap(`${ID}-discard-confirm`);

    expect((await screen.findByTestId(`${ID}-title`)).textContent).toBe("Nogi");
    expect(alerts.titles()).toStrictEqual([]);

    await tap(`${ID}-rpe-5`);
    await tap(`${ID}-discard`);
    await tap(`${ID}-discard-confirm`);

    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    expect(screen.queryByTestId("training-drafts-inbox")).toBeNull();
    expect(memory.removedSessions).toStrictEqual([newerReady.id, olderReady.id]);
    expect(alerts.titles()).toStrictEqual([]);
  });
});
