import { Day } from "@body-os/domain/telemetry/day";
import { StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { PreviousPerformance } from "@body-os/domain/training/training-load";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import {
  bench,
  cockpit,
  row,
  squat,
  templateOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { TrainingScreen } from "./training-screen.tsx";

const upper = templateOf("00000000-0000-4000-9000-000000000009", {
  name: TemplateName.make("Góra A"),
  exercises: [
    TemplateExercise.make({
      exerciseId: bench.id,
      targetSets: 2,
      targetRepsMin: 6,
      targetRepsMax: 8,
      targetRir: 2,
    }),
  ],
});

const benchBefore = new PreviousPerformance({
  exerciseId: bench.id,
  strengthSessionId: StrengthSessionId.make("00000000-0000-4000-a000-000000000009"),
  day: Day.make("2026-12-02"),
  sets: [
    { kind: "working", load: 80, reps: 8, rir: 2 },
    { kind: "working", load: 82.5, reps: 6, rir: 1 },
  ],
  topE1rm: 102,
});

const recordingHaptics = () => {
  const felt: Array<keyof HapticFeedback> = [];

  return {
    felt,
    haptics: {
      selection: () => felt.push("selection"),
      success: () => felt.push("success"),
      failure: () => felt.push("failure"),
    },
  };
};

const renderTraining = (
  memory: ReturnType<typeof trainingInMemory>,
  haptics: HapticFeedback = recordingHaptics().haptics,
) =>
  renderSignedIn(
    <HapticsProvider value={haptics}>
      <TrainingScreen />
    </HapticsProvider>,
    clientsWith({}, noDiagnostics, memory.training),
  );

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

describe("TrainingScreen", () => {
  it("shows the recovery signal, no Templates yet and an empty week", async () => {
    renderTraining(
      trainingInMemory({
        dailyCockpit: cockpit({
          severity: "watch",
          headline: "Blokada nocnej regeneracji",
          recommendation: "Połóż się dziś wcześniej.",
        }),
      }),
    );

    expect(await screen.findByTestId("training-recovery-watch")).toBeTruthy();
    expect(screen.getByTestId("training-recovery-title").textContent).toBe(
      "Blokada nocnej regeneracji",
    );
    expect(screen.getByText("Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych.")).toBeTruthy();
    expect(screen.getByText("Połóż się dziś wcześniej.")).toBeTruthy();
    expect(await screen.findByTestId("training-templates-empty")).toBeTruthy();
    expect(await screen.findByTestId("training-volume-empty")).toBeTruthy();
  });

  it("stays quiet when the watch has no data for today", async () => {
    renderTraining(trainingInMemory({ dailyCockpit: cockpit({ hasTelemetry: false }) }));

    expect(await screen.findByTestId("training-recovery-quiet")).toBeTruthy();
    expect(
      screen.getByText("Brak danych z zegarka na dziś. Trenuj według samopoczucia."),
    ).toBeTruthy();
  });

  it("holds the recovery banner's place while the Daily Cockpit loads", async () => {
    const memory = trainingInMemory();

    renderTraining({
      ...memory,
      training: { ...memory.training, getDailyCockpit: Effect.never },
    });

    expect(await screen.findByTestId("training-templates-empty")).toBeTruthy();
    expect(screen.getByTestId("training-recovery-loading")).toBeTruthy();
    expect(screen.queryByTestId("training-recovery-title")).toBeNull();
  });

  it("draws the Training cards as skeletons until the Exercise Catalog loads", async () => {
    const memory = trainingInMemory();

    renderTraining({
      ...memory,
      training: { ...memory.training, listExercises: Effect.never },
    });

    expect(await screen.findByTestId("training-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("training-templates")).toBeNull();
  });

  it("creates a Template from the Exercise Catalog with its target Sets", async () => {
    const memory = trainingInMemory();

    renderTraining(memory);
    await screen.findByTestId("training-templates-empty");
    await tap("training-template-new");

    await tap("training-template-save");
    expect(screen.getByTestId("training-template-notice").textContent).toBe(
      "Podaj nazwę i wybierz co najmniej jedno ćwiczenie.",
    );

    type("training-template-name", "  Nogi ");
    await tap(`training-catalog-${squat.id}`);
    await tap(`training-catalog-${row.id}`);
    await tap(`training-catalog-${row.id}`);
    await tap(`training-template-sets-more-${squat.id}`);

    expect(screen.getByTestId(`training-catalog-${squat.id}`).getAttribute("aria-checked")).toBe(
      "true",
    );

    await tap("training-template-save");

    expect(memory.created).toStrictEqual([
      {
        name: "Nogi",
        exercises: [
          {
            exerciseId: squat.id,
            targetSets: 4,
            targetRepsMin: 8,
            targetRepsMax: 12,
            targetRir: 2,
            restSeconds: null,
            warmUpSets: 0,
            targetLoadKg: null,
            loadMode: "progression",
          },
        ],
      },
    ]);
    await waitFor(() => expect(screen.queryByTestId("training-template-sheet")).toBeNull());
    expect(await screen.findByText("Nogi")).toBeTruthy();
    expect(screen.getByText("Ćwiczenia: 1 · Serie: 4")).toBeTruthy();
  });

  it("removes a Template after a second tap", async () => {
    renderTraining(trainingInMemory({ templates: [upper] }));

    await screen.findByText("Góra A");
    await tap(`training-template-remove-${upper.id}`);
    expect(screen.getByText("Usunąć szablon Góra A?")).toBeTruthy();
    await tap(`training-template-remove-confirm-${upper.id}`);

    expect(await screen.findByTestId("training-templates-empty")).toBeTruthy();
  });

  it("logs a Strength Session from a Template with SetTileRow and refreshes the Weekly Volume", async () => {
    const memory = trainingInMemory({ templates: [upper], previous: [benchBefore] });
    const { felt, haptics } = recordingHaptics();

    renderTraining(memory, haptics);
    await screen.findByText("Góra A");
    await tap(`training-template-start-${upper.id}`);

    expect(screen.getByTestId("training-session-title").textContent).toBe("Góra A");
    expect(await screen.findByText("Poprzednio 2 gru: 80 × 8, 82,5 × 6")).toBeTruthy();

    type("training-set-1-1-load", "85");
    type("training-set-1-1-reps", "7");
    await tap("training-set-1-1-tile");
    expect(screen.getByTestId("training-set-1-1-tile").getAttribute("aria-checked")).toBe("true");

    await tap("training-set-1-2-rir");
    await tap("training-set-1-2-rir-1");
    await tap("training-set-1-2-tile");
    expect(screen.getByTestId("training-set-1-2-load")).toHaveProperty("value", "82,5");

    await tap("training-exercise-1-add-set");
    await tap("training-set-1-3-rir");
    await tap("training-set-1-3-warm-up");
    type("training-set-1-3-load", "40");
    await tap("training-set-1-3-tile");

    expect(screen.getByTestId("training-session-progress").textContent).toBe(
      "Trwa trening · potwierdzone serie: 3",
    );

    await tap("training-session-finish");

    expect(memory.logged).toHaveLength(1);
    expect(memory.logged[0]).toMatchObject({
      templateId: upper.id,
      exercises: [
        {
          exerciseId: bench.id,
          sets: [
            { kind: "working", load: 85, reps: 7, rir: 2 },
            { kind: "working", load: 82.5, reps: 6, rir: 1 },
            { kind: "warmUp", load: 40, reps: 6, rir: 1 },
          ],
        },
      ],
    });
    expect(felt.at(-1)).toBe("success");
    expect(await screen.findByTestId("training-saved")).toBeTruthy();
    expect((await screen.findByTestId("training-volume-chest-sets")).textContent).toBe("2");
    expect(screen.getByText("Ćwiczenia: 1 · Serie robocze: 2")).toBeTruthy();
  });

  it("refuses a Set without a Load and a Session without a confirmed Set", async () => {
    const memory = trainingInMemory();
    const { felt, haptics } = recordingHaptics();

    renderTraining(memory, haptics);
    await screen.findByTestId("training-templates-empty");
    await tap("training-ad-hoc-start");
    await tap("training-session-add-exercise");
    await tap(`training-picker-${squat.id}`);

    expect(screen.getByText("Przysiad ze sztangą")).toBeTruthy();
    expect(await screen.findByText("Pierwszy raz: brak poprzedniego wyniku.")).toBeTruthy();

    await tap("training-set-1-1-tile");
    expect(screen.getByTestId("training-set-1-1-invalid")).toBeTruthy();
    expect(felt.at(-1)).toBe("failure");

    await tap("training-session-finish");
    expect(screen.getByTestId("training-session-notice").textContent).toBe(
      "Potwierdź co najmniej jedną serię, zanim zapiszesz trening.",
    );
    expect(memory.logged).toStrictEqual([]);

    await tap("training-session-discard");
    await tap("training-session-discard");
    expect(await screen.findByTestId("training-templates")).toBeTruthy();
  });
});
