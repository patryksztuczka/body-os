import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import {
  customPress,
  garminBench,
  squat,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const openExercises = async () => {
  const memory = trainingInMemory({ exercises: [garminBench, squat, customPress] });

  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training));
  await tap("training-tabs-exercises");
  await screen.findByTestId(`training-catalog-${squat.id}`);

  return memory;
};

const isListed = (id: string) => screen.queryByTestId(`training-catalog-${id}`) !== null;

describe("ExercisesTab", () => {
  it("finds an Exercise by its English name and clears the search", async () => {
    await openExercises();
    type("training-catalog-search", "dumbbell");

    await waitFor(() => expect(isListed(squat.id)).toBe(false));
    expect(isListed(garminBench.id)).toBe(true);
    expect(screen.getByText("Dumbbell Bench Press · Klatka · Hantle")).toBeTruthy();

    await tap("training-catalog-search-clear");
    await waitFor(() => expect(isListed(squat.id)).toBe(true));
  });

  it("narrows the catalog by tab, Muscle Group and equipment", async () => {
    await openExercises();
    await tap("training-catalog-tab-custom");
    await waitFor(() => expect(isListed(squat.id)).toBe(false));
    expect(isListed(customPress.id)).toBe(true);

    await tap("training-catalog-tab-all");
    await tap("training-catalog-muscle-chest");
    await tap("training-catalog-equipment-dumbbell");
    await waitFor(() => expect(isListed(customPress.id)).toBe(false));
    expect(isListed(garminBench.id)).toBe(true);
  });

  it("marks a favourite with one tap", async () => {
    await openExercises();
    await tap(`training-catalog-favourite-${squat.id}`);

    expect(
      screen.getByTestId(`training-catalog-favourite-${squat.id}`).getAttribute("aria-checked"),
    ).toBe("true");
    await tap("training-catalog-tab-favourites");
    await waitFor(() => expect(isListed(garminBench.id)).toBe(false));
    expect(isListed(squat.id)).toBe(true);
  });

  it("creates an Exercise with a Garmin equivalent and opens it", async () => {
    const memory = await openExercises();

    await tap("training-catalog-new");
    await tap("training-exercise-new-save");
    expect(textOf("training-exercise-new-status")).toBe("Podaj nazwę i główną partię.");

    type("training-exercise-new-name", "Wyciskanie Smith");
    await tap("training-exercise-new-primary-chest");
    await tap("training-exercise-new-secondary-triceps");
    await tap("training-exercise-new-equipment-machine");
    await tap("training-exercise-new-garmin");
    await tap(`training-garmin-picker-${garminBench.id}`);
    await tap("training-exercise-new-save");

    expect(memory.createdExercises).toStrictEqual([
      {
        name: "Wyciskanie Smith",
        primaryMuscleGroup: "chest",
        secondaryMuscleGroups: ["triceps"],
        equipment: "machine",
        garminCategory: "BENCH_PRESS",
        garminExerciseName: "DUMBBELL_BENCH_PRESS",
      },
    ]);
    expect((await screen.findByTestId("training-exercise-detail-name")).textContent).toBe(
      "Wyciskanie Smith",
    );
  });
});
