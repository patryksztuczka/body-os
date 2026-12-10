import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import { garminBench, squat, templateOf, trainingInMemory } from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const target = (exerciseId: TemplateExercise["exerciseId"]) =>
  TemplateExercise.make({
    exerciseId,
    targetSets: 3,
    targetRepsMin: 8,
    targetRepsMax: 12,
    targetRir: 2,
  });

const upper = templateOf("00000000-0000-4000-9000-000000000009", {
  name: TemplateName.make("Góra A"),
  exercises: [target(garminBench.id), target(squat.id)],
});

const onlyGarmin = templateOf("00000000-0000-4000-9000-000000000008", {
  name: TemplateName.make("Długi"),
  exercises: Array.from({ length: 26 }, () => target(garminBench.id)),
});

const openTemplates = async (templates = [upper]) => {
  const memory = trainingInMemory({ exercises: [garminBench, squat], templates });

  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training));
  await tap("training-tabs-templates");
  await screen.findByTestId("training-templates");

  return memory;
};

describe("TemplatesTab", () => {
  it("warns about Exercises the watch does not know and about too many steps", async () => {
    await openTemplates([upper, onlyGarmin]);

    expect(screen.getByText("Ćwiczenia: 2 · Serie: 6")).toBeTruthy();
    expect(textOf(`training-template-unmapped-${upper.id}`)).toBe("Bez Garmina: 1");
    expect(screen.queryByTestId(`training-template-unmapped-${onlyGarmin.id}`)).toBeNull();
    expect(textOf(`training-template-steps-${onlyGarmin.id}`)).toBe("78 / 50 kroków");

    await tap(`training-template-edit-${onlyGarmin.id}`);
    expect(textOf("training-template-watch-warning")).toBe("Za dużo kroków. Zegarek mieści 50.");
  });

  it("edits a Template: order, reps, warm-up, rest and a fixed Load, with a live watch preview", async () => {
    const memory = await openTemplates();

    await tap(`training-template-edit-${upper.id}`);
    expect(screen.getByTestId("training-template-name")).toHaveProperty("value", "Góra A");
    expect(textOf("training-template-watch-steps")).toBe("6 / 50 kroków");
    expect(textOf("training-template-watch-example")).toBe(
      "Wyciskanie hantli na ławce: 8–12 powt. · progresja",
    );
    expect(textOf("training-template-watch-warning")).toBe(
      "Bez odpowiednika Garmina: Przysiad ze sztangą",
    );

    await tap("training-template-exercise-2-up");
    await tap("training-template-exercise-2-open");
    await tap("training-template-exercise-2-reps-min-less");
    await tap("training-template-exercise-2-warm-up-more");
    await tap("training-template-exercise-2-rest-120");
    await tap("training-template-exercise-2-load-fixed");
    type("training-template-exercise-2-load", "x");
    await tap("training-template-save");
    expect(textOf("training-template-notice")).toBe("Popraw ciężar: od 0 do 1000 kg.");

    type("training-template-exercise-2-load", "32,5");
    expect(textOf("training-template-watch-steps")).toBe("7 / 50 kroków");
    await tap("training-template-exercise-1-remove");
    expect(textOf("training-template-watch-example")).toBe(
      "Wyciskanie hantli na ławce: 7–12 powt. · 32,5 kg",
    );
    expect(screen.queryByTestId("training-template-watch-warning")).toBeNull();

    await tap("training-template-save");

    expect(memory.updated).toStrictEqual([
      {
        id: upper.id,
        name: "Góra A",
        exercises: [
          {
            exerciseId: garminBench.id,
            targetSets: 3,
            targetRepsMin: 7,
            targetRepsMax: 12,
            targetRir: 2,
            restSeconds: 120,
            warmUpSets: 1,
            targetLoadKg: 32.5,
            loadMode: "fixed",
          },
        ],
      },
    ]);
    await waitFor(() => expect(screen.queryByTestId("training-template-sheet")).toBeNull());
    expect(await screen.findByText("Ćwiczenia: 1 · Serie: 3")).toBeTruthy();
  });

  it("plans a Template from its card", async () => {
    await openTemplates();
    await tap(`training-template-plan-${upper.id}`);

    expect(screen.getByTestId("training-plan-title")).toHaveProperty("value", "Góra A");
    expect(
      screen.getByTestId(`training-plan-template-${upper.id}`).getAttribute("aria-checked"),
    ).toBe("true");
  });
});
