import { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import { GarminCategory } from "@body-os/domain/training/exercise";
import { GarminExerciseTakenError } from "@body-os/domain/training/training.errors";
import { ExerciseWatchAlias, ExerciseWatchAliasId } from "@body-os/domain/training/watch-alias";
import { screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf } from "../../../test/interact.tsx";
import {
  customPress,
  garminBench,
  squat,
  strengthSessionOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const exercises = [garminBench, squat, customPress];

const squatted = (id: number, day: string, load: number) =>
  strengthSessionOf(`00000000-0000-4000-a000-00000000004${id}`, {
    day: Day.make(day),
    exercises: [{ exerciseId: squat.id, sets: [{ kind: "working", load, reps: 5, rir: 1 }] }],
  });

const before = squatted(1, "2026-11-02", 100);

const latest = squatted(2, "2026-12-01", 110);

const pointOf = ({ id, day }: typeof before, e1rm: number) => ({
  strengthSessionId: id,
  day,
  e1rm,
});

const alias = new ExerciseWatchAlias({
  id: ExerciseWatchAliasId.make("00000000-0000-4000-8000-0000000000d1"),
  garminCategory: GarminCategory.make("SQUAT"),
  garminExerciseName: null,
  exerciseId: squat.id,
  createdAt: DateTime.makeUnsafe("2026-12-01T08:00:00.000Z"),
});

const open = async (
  exercise: Exercise,
  { training }: Pick<ReturnType<typeof trainingInMemory>, "training">,
) => {
  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, training));
  await tap("training-tabs-exercises");
  await tap(`training-catalog-${exercise.id}`);
  await screen.findByTestId("training-exercise-detail-e1rm");
};

describe("ExerciseDetailScreen", () => {
  it("shows the latest e1RM, its change, the best Set and the confirmed Sets", async () => {
    await open(
      squat,
      trainingInMemory({
        exercises,
        sessions: [latest],
        olderSessions: [before],
        progression: [
          {
            exerciseId: squat.id,
            exerciseName: squat.name,
            points: [pointOf(before, 120), pointOf(latest, 132)],
          },
        ],
      }),
    );

    expect(textOf("training-exercise-detail-e1rm-value")).toBe("132,0 kg");
    expect(textOf("training-exercise-detail-change")).toBe("+12,0\u00A0kg");
    expect(textOf("training-exercise-detail-best")).toBe("Najlepsza seria: 110 × 5 @ 1 · 1 gru");
    expect(screen.getByTestId("training-exercise-detail-chart")).toBeTruthy();
    expect(
      (await screen.findByTestId(`training-exercise-detail-session-${before.id}-sets`)).textContent,
    ).toBe("100 × 5 @ 1");

    await tap(`training-exercise-detail-session-${before.id}`);
    expect(textOf("training-exercise-detail-e1rm-value")).toBe("120,0 kg");
    expect(textOf("training-exercise-detail-e1rm-day")).toBe("Szacowane 1RM · 2 lis");
  });

  it("stays calm without sessions, and draws no chart from one", async () => {
    await open(squat, trainingInMemory({ exercises }));
    expect(screen.getByTestId("training-exercise-detail-empty")).toBeTruthy();
  });

  it("waits for a second session before it draws the chart", async () => {
    await open(
      squat,
      trainingInMemory({
        exercises,
        sessions: [latest],
        progression: [
          { exerciseId: squat.id, exerciseName: squat.name, points: [pointOf(latest, 132)] },
        ],
      }),
    );

    expect(screen.getByTestId("training-exercise-detail-needs-two")).toBeTruthy();
    expect(screen.queryByTestId("training-exercise-detail-chart")).toBeNull();
    expect(screen.queryByTestId("training-exercise-detail-change")).toBeNull();
  });

  it("gives a custom Exercise a Garmin equivalent", async () => {
    const memory = trainingInMemory({ exercises });

    await open(customPress, memory);
    expect(textOf("training-exercise-detail-mapping-value")).toBe("Brak dopasowania na zegarku");

    await tap("training-exercise-detail-mapping-change");
    await tap(`training-garmin-picker-${garminBench.id}`);

    expect(memory.mapped).toStrictEqual([
      {
        id: customPress.id,
        garminCategory: "BENCH_PRESS",
        garminExerciseName: "DUMBBELL_BENCH_PRESS",
      },
    ]);
    await waitFor(() =>
      expect(textOf("training-exercise-detail-mapping-value")).toBe(
        "BENCH_PRESS / DUMBBELL_BENCH_PRESS",
      ),
    );
  });

  it("keeps the equivalent of a mapped built-in Exercise", async () => {
    await open(garminBench, trainingInMemory({ exercises }));

    expect(screen.queryByTestId("training-exercise-detail-mapping-change")).toBeNull();
  });

  it("copies a built-in Exercise Garmin does not have into a custom one with an equivalent", async () => {
    const memory = trainingInMemory({ exercises });

    await open(squat, memory);
    expect(screen.queryByTestId("training-exercise-detail-mapping-change")).toBeNull();
    expect(screen.getByTestId("training-exercise-detail-copy-hint")).toBeTruthy();

    await tap("training-exercise-detail-copy");
    expect(screen.getByTestId("training-exercise-new-name")).toHaveProperty(
      "value",
      "Przysiad ze sztangą (własne)",
    );
    await tap("training-exercise-new-garmin");
    await tap(`training-garmin-picker-${garminBench.id}`);
    await tap("training-exercise-new-save");

    expect(memory.createdExercises).toStrictEqual([
      {
        name: "Przysiad ze sztangą (własne)",
        primaryMuscleGroup: "quadriceps",
        secondaryMuscleGroups: [],
        equipment: "barbell",
        garminCategory: "BENCH_PRESS",
        garminExerciseName: "DUMBBELL_BENCH_PRESS",
      },
    ]);
    await waitFor(() =>
      expect(textOf("training-exercise-detail-name")).toBe("Przysiad ze sztangą (własne)"),
    );
    expect(textOf("training-exercise-detail-mapping-value")).toBe(
      "BENCH_PRESS / DUMBBELL_BENCH_PRESS",
    );
  });

  it("says why the api refused an equivalent", async () => {
    await open(customPress, {
      training: {
        ...trainingInMemory({ exercises }).training,
        updateExerciseMapping: () =>
          Effect.fail(
            new GarminExerciseTakenError({
              garminCategory: garminBench.garminCategory ?? alias.garminCategory,
              garminExerciseName: garminBench.garminExerciseName,
            }),
          ),
      },
    });
    await tap("training-exercise-detail-mapping-change");
    await tap(`training-garmin-picker-${garminBench.id}`);

    expect(textOf("training-exercise-detail-mapping-notice")).toBe(
      "Nie udało się zapisać: ten odpowiednik Garmina ma już inne ćwiczenie z katalogu. Dodaj własne ćwiczenie i przypisz go tam.",
    );
  });

  it("forgets a name the watch used", async () => {
    const memory = trainingInMemory({ exercises, aliases: [alias] });

    await open(squat, memory);
    await screen.findByText("SQUAT");
    await tap(`training-exercise-detail-alias-remove-${alias.id}`);

    expect(memory.removedAliases).toStrictEqual([alias.id]);
    await waitFor(() => expect(screen.queryByText("SQUAT")).toBeNull());
  });
});
