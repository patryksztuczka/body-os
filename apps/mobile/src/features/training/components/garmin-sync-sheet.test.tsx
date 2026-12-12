import { WorkoutSyncUnavailableError } from "@body-os/domain/training/training.errors";
import { WatchPushSummary } from "@body-os/domain/training/watch-sync";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf } from "../../../test/interact.tsx";
import { shiftDay } from "../calendar.ts";
import {
  plannedWorkoutOf,
  strengthSessionOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const today = dayOf(localNow());

const refused = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
  day: shiftDay(today, 2),
  title: "Góra A",
  exercises: [],
  syncStatus: "failed",
  syncError: "Brak odpowiednika na zegarku Garmin dla: Prostowanie nóg na maszynie.",
});

const later = plannedWorkoutOf("00000000-0000-4000-b000-000000000002", {
  day: shiftDay(today, 10),
  title: "Nogi",
  exercises: [],
});

const openSync = async (memory: Pick<ReturnType<typeof trainingInMemory>, "training">) => {
  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training));
  await tap("training-sync-open");
  await screen.findByTestId("training-sync-upcoming");
};

describe("GarminSyncSheet", () => {
  it("lists the plan within the horizon and why Garmin refused a workout", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [refused, later] });

    await openSync(memory);

    expect(textOf(`training-sync-workout-${refused.id}-status`)).toBe("Błąd");
    expect(textOf(`training-sync-workout-${refused.id}-error`)).toBe(
      "Brak odpowiednika na zegarku Garmin dla: Prostowanie nóg na maszynie.",
    );
    expect(screen.getByTestId(`training-sync-workout-${later.id}`)).toBeTruthy();

    await tap("training-sync-horizon-7");

    expect(memory.preferences).toStrictEqual([{ autoPushEnabled: true, horizonDays: 7 }]);
    await waitFor(() =>
      expect(screen.queryByTestId(`training-sync-workout-${later.id}`)).toBeNull(),
    );
  });

  it("turns automatic sending off", async () => {
    const memory = trainingInMemory();

    await openSync(memory);
    await act(async () => {
      fireEvent.click(within(screen.getByTestId("training-sync-auto")).getByRole("switch"));
    });

    expect(memory.preferences).toStrictEqual([{ autoPushEnabled: false, horizonDays: 14 }]);
    expect(textOf("training-sync-preferences-notice")).toBe("Ustawienia zapisane.");
  });

  it("sends the plan and fetches a draft for the phone's own day", async () => {
    const draft = strengthSessionOf("00000000-0000-4000-a000-000000000031", {
      day: today,
      exercises: [],
      status: "draft",
    });

    const memory = trainingInMemory({ plannedWorkouts: [refused, later], onWatch: [draft] });

    await openSync(memory);
    await tap("training-sync-push");
    expect(memory.pushed).toStrictEqual([{ day: today }]);
    expect(textOf("training-sync-notice")).toBe("Wysłano 2 treningi");

    await tap("training-sync-pull");
    expect(memory.pulled).toStrictEqual([{ day: today }]);
    expect(textOf("training-sync-notice")).toBe("Pobrano 1 szkic z zegarka");
    expect(await screen.findByTestId("training-drafts-inbox")).toBeTruthy();
    expect(textOf("training-sync-draft-count")).toBe("1");
  });

  it("tells an empty plan from a plan that is already on the watch", async () => {
    const nothingPushed = {
      pushWorkoutsToWatch: () =>
        Effect.succeed(
          new WatchPushSummary({
            from: today,
            to: today,
            pushed: 0,
            failed: 0,
            plannedWorkouts: [],
          }),
        ),
    };

    await openSync({ training: { ...trainingInMemory().training, ...nothingPushed } });
    await tap("training-sync-push");
    expect(textOf("training-sync-notice")).toBe("Brak zaplanowanych treningów do wysłania");
    cleanup();

    await openSync({
      training: { ...trainingInMemory({ plannedWorkouts: [later] }).training, ...nothingPushed },
    });
    await tap("training-sync-push");
    expect(textOf("training-sync-notice")).toBe("Zegarek ma już cały plan");
  });

  it.each([
    ["training-sync-push", "pushWorkoutsToWatch"],
    ["training-sync-pull", "syncTrainingFromWatch"],
    ["training-sync-horizon-7", "updateSyncSettings"],
  ] as const)("locks every control after %s until the api answers", async (control, operation) => {
    await openSync({
      training: { ...trainingInMemory().training, [operation]: () => Effect.never },
    });
    await tap(control);

    for (const button of ["push", "pull", "horizon-7", "horizon-28"]) {
      expect(screen.getByTestId(`training-sync-${button}`).getAttribute("aria-disabled")).toBe(
        "true",
      );
    }

    expect(within(screen.getByTestId("training-sync-auto")).getByRole("switch")).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("says in Polish that Garmin does not answer", async () => {
    await openSync({
      training: {
        ...trainingInMemory().training,
        syncTrainingFromWatch: () =>
          Effect.fail(new WorkoutSyncUnavailableError({ operation: "pull", reason: "HTTP 503" })),
      },
    });
    await tap("training-sync-pull");

    expect(textOf("training-sync-notice")).toBe(
      "Synchronizacja nieudana: Garmin nie odpowiada. Spróbuj za chwilę.",
    );
  });
});
