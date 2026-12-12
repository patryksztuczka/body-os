import { TrainingUnavailableError } from "@body-os/client-runtime/training";
import { Day } from "@body-os/domain/telemetry/day";
import { WorkoutTitle } from "@body-os/domain/training/planned-workout";
import { SessionNote } from "@body-os/domain/training/strength-session";
import { screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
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

const ID = "training-session-detail";

const startedAt = DateTime.makeUnsafe("2026-12-04T17:00:00.000Z");

const endedAt = DateTime.makeUnsafe("2026-12-04T18:12:00.000Z");

const session = strengthSessionOf("00000000-0000-4000-a000-000000000021", {
  day: Day.make("2026-12-04"),
  startedAt,
  endedAt,
  source: "garmin",
  titleSnapshot: WorkoutTitle.make("Góra A"),
  perceivedExertion: 8,
  note: SessionNote.make("Lewy bark sztywny"),
  exercises: [
    {
      exerciseId: bench.id,
      sets: [
        { kind: "warmUp", load: 40, reps: 10, rir: null },
        { kind: "working", load: 80, reps: 8, rir: 1.5 },
        { kind: "working", load: 82.5, reps: 6, rir: null },
      ],
    },
    { exerciseId: row.id, sets: [{ kind: "working", load: 60, reps: 10, rir: null }] },
  ],
});

const open = async (
  memory: Pick<ReturnType<typeof trainingInMemory>, "training">,
  id = session.id,
) => {
  const { felt, haptics } = recordingHaptics();

  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training), haptics);
  await tap(`training-recent-${id}`);
  await screen.findByTestId(`${ID}-title`);

  return felt;
};

describe("StrengthSessionDetailScreen", () => {
  it("shows the session, every Set and the best e1RM of an Exercise", async () => {
    await open(trainingInMemory({ sessions: [session] }));

    expect(textOf(`${ID}-title`)).toBe("Góra A");
    expect(textOf(`${ID}-when`)).toBe("Piątek, 4 grudnia · 1 h 12 min");
    expect(textOf(`${ID}-source`)).toBe("Zegarek");
    expect(textOf(`${ID}-exertion`)).toBe("RPE 8/10");
    expect(textOf(`${ID}-note-text`)).toBe("Lewy bark sztywny");
    expect(textOf(`${ID}-exercise-1-set-1`)).toBe("R40 kg × 10");
    expect(textOf(`${ID}-exercise-1-set-2`)).toBe("180 kg × 8RIR 1,5");
    expect(textOf(`${ID}-exercise-1-e1rm`)).toBe("Szacowane 1RM: 105,3 kg");
  });

  it("names a session without a Template and leaves out what was not logged", async () => {
    const plain = strengthSessionOf("00000000-0000-4000-a000-000000000022", {
      day: Day.make("2026-12-04"),
      exercises: [
        { exerciseId: squat.id, sets: [{ kind: "working", load: 0, reps: 20, rir: null }] },
      ],
    });

    await open(trainingInMemory({ sessions: [plain] }), plain.id);

    expect(textOf(`${ID}-title`)).toBe("Trening bez szablonu");
    expect(textOf(`${ID}-when`)).toBe("Piątek, 4 grudnia");
    expect(textOf(`${ID}-source`)).toBe("Telefon");
    expect(screen.queryByTestId(`${ID}-exertion`)).toBeNull();
    expect(screen.queryByTestId(`${ID}-exercise-1-e1rm`)).toBeNull();
  });

  it("opens an Exercise from its name", async () => {
    await open(trainingInMemory({ sessions: [session] }));
    await tap(`${ID}-exercise-1-open`);

    expect((await screen.findByTestId("training-exercise-detail-name")).textContent).toBe(
      bench.name,
    );
  });

  it("saves the changed Sets, Exercises, Perceived Exertion and note", async () => {
    const memory = trainingInMemory({ sessions: [session] });
    const felt = await open(memory);

    await tap(`${ID}-edit`);
    await tap(`${ID}-exercise-1-toggle`);
    type(`${ID}-exercise-1-set-2-load`, "85");
    await tap(`${ID}-exercise-1-set-3-more`);
    await tap(`${ID}-exercise-1-set-3-remove`);
    await tap(`${ID}-exercise-1-add-set`);
    type(`${ID}-exercise-1-set-3-reps`, "5");
    await tap(`${ID}-exercise-2-toggle`);
    await tap(`${ID}-exercise-2-remove`);
    await tap(`${ID}-exercise-2-remove-confirm`);
    await tap(`${ID}-add-exercise`);
    await tap(`training-picker-${squat.id}`);

    await tap(`${ID}-save`);
    expect(textOf(`${ID}-notice`)).toBe(
      "Uzupełnij ciężar (0–1000 kg) i powtórzenia (1–100) w każdej serii.",
    );
    expect(memory.edited).toStrictEqual([]);

    type(`${ID}-exercise-2-set-1-load`, "100");
    type(`${ID}-exercise-2-set-1-reps`, "5");
    await tap(`${ID}-rpe-8`);
    type(`${ID}-note`, "");
    await tap(`${ID}-save`);

    expect(memory.edited).toStrictEqual([
      {
        id: session.id,
        day: session.day,
        startedAt,
        endedAt,
        note: undefined,
        perceivedExertion: undefined,
        exercises: [
          {
            exerciseId: bench.id,
            sets: [
              { kind: "warmUp", load: 40, reps: 10 },
              { kind: "working", load: 85, reps: 8, rir: 1.5 },
              { kind: "working", load: 85, reps: 5 },
            ],
          },
          { exerciseId: squat.id, sets: [{ kind: "working", load: 100, reps: 5 }] },
        ],
      },
    ]);
    expect(felt.at(-1)).toBe("success");
    expect(textOf(`${ID}-notice`)).toBe("Zmiany zapisane.");
    expect(textOf(`${ID}-exercise-1-set-3`)).toBe("285 kg × 5");
    expect(screen.queryByTestId(`${ID}-note-text`)).toBeNull();
  });

  it("reassigns a Set to another Exercise and merges adjacent matching Exercises", async () => {
    const memory = trainingInMemory({ sessions: [session] });

    await open(memory);
    await tap(`${ID}-edit`);
    await tap(`${ID}-exercise-1-toggle`);
    await tap(`${ID}-exercise-1-set-3-more`);
    await tap(`${ID}-exercise-1-set-3-reassign`);
    expect(
      screen.getByText("Przypisz serię do ćwiczenia", { selector: "[role=heading]" }),
    ).toBeTruthy();
    await tap(`training-picker-${row.id}`);

    expect(textOf(`${ID}-exercise-1-name`)).toBe(bench.name);
    expect(textOf(`${ID}-exercise-2-name`)).toBe(row.name);
    expect(screen.getByTestId(`${ID}-exercise-2-set-1-load`)).toHaveProperty("value", "82,5");
    expect(screen.getByTestId(`${ID}-exercise-2-set-2-load`)).toHaveProperty("value", "60");

    await tap(`${ID}-save`);

    expect(memory.edited).toMatchObject([
      {
        exercises: [
          {
            exerciseId: bench.id,
            sets: [
              { kind: "warmUp", load: 40, reps: 10 },
              { kind: "working", load: 80, reps: 8, rir: 1.5 },
            ],
          },
          {
            exerciseId: row.id,
            sets: [
              { kind: "working", load: 82.5, reps: 6 },
              { kind: "working", load: 60, reps: 10 },
            ],
          },
        ],
      },
    ]);
  });

  it.each(["cancel", "back"])("asks before %s drops the changes", async (way) => {
    const memory = trainingInMemory({ sessions: [session] });
    const alerts = recordingAlerts();

    await open(memory);
    await tap(`${ID}-edit`);
    await tap(`${ID}-rpe-3`);
    await tap(`${ID}-${way}`);
    expect(alerts.titles()).toStrictEqual(["Odrzucić zmiany?"]);
    await alerts.press("Edytuj dalej");
    expect(screen.getByTestId(`${ID}-rpe-3`).getAttribute("aria-checked")).toBe("true");

    await tap(`${ID}-${way}`);
    await alerts.press("Odrzuć zmiany");
    await waitFor(() => expect(screen.queryByTestId(`${ID}-editor`)).toBeNull());
    expect(screen.queryByTestId(ID) === null).toBe(way === "back");
    expect(memory.edited).toStrictEqual([]);
  });

  it("asks nothing when nothing changed or the changes are saved", async () => {
    const alerts = recordingAlerts();

    await open(trainingInMemory({ sessions: [session] }));
    await tap(`${ID}-edit`);
    await tap(`${ID}-rpe-3`);
    await tap(`${ID}-rpe-8`);
    await tap(`${ID}-cancel`);
    expect(textOf(`${ID}-exertion`)).toBe("RPE 8/10");

    await tap(`${ID}-edit`);
    await tap(`${ID}-rpe-3`);
    await tap(`${ID}-save`);
    await waitFor(() => expect(textOf(`${ID}-exertion`)).toBe("RPE 3/10"));
    await tap(`${ID}-back`);
    await waitFor(() => expect(screen.queryByTestId(ID)).toBeNull());
    expect(alerts.titles()).toStrictEqual([]);
  });

  it("deletes the session only after a question", async () => {
    const memory = trainingInMemory({ sessions: [session] });

    await open(memory);
    await tap(`${ID}-delete`);
    await tap(`${ID}-delete-cancel`);
    expect(memory.removedSessions).toStrictEqual([]);

    await tap(`${ID}-delete`);
    await tap(`${ID}-delete-confirm`);
    expect(memory.removedSessions).toStrictEqual([session.id]);
    await waitFor(() => expect(screen.queryByTestId(`${ID}-title`)).toBeNull());
    await waitFor(() => expect(screen.queryByTestId(`training-recent-${session.id}`)).toBeNull());
  });

  it("says why the session could not be deleted", async () => {
    await open({
      training: {
        ...trainingInMemory({ sessions: [session] }).training,
        removeStrengthSession: () =>
          Effect.fail(new TrainingUnavailableError({ reason: "connection refused" })),
      },
    });
    await tap(`${ID}-delete`);
    await tap(`${ID}-delete-confirm`);

    expect(textOf(`${ID}-notice`)).toBe("Nie udało się zapisać: brak połączenia z serwerem.");
    expect(screen.getByTestId(`${ID}-title`)).toBeTruthy();
  });
});
