import { TrainingUnavailableError } from "@body-os/client-runtime/training";
import { Day } from "@body-os/domain/telemetry/day";
import { StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise } from "@body-os/domain/training/template";
import { PreviousPerformance } from "@body-os/domain/training/training-load";
import { assert, describe, expect, it } from "@effect/vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Layer } from "effect";
import type { Duration } from "effect";
import { TestClock } from "effect/testing";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { recordingHaptics, renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import {
  bench,
  plannedWorkoutOf,
  row,
  squat,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const planned = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
  day: dayOf(localNow()),
  title: "Góra A",
  exercises: [
    {
      ...TemplateExercise.make({
        exerciseId: bench.id,
        targetSets: 2,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetRir: null,
        restSeconds: 120,
        warmUpSets: 1,
      }),
      suggestedLoadKg: 80,
    },
    {
      ...TemplateExercise.make({
        exerciseId: row.id,
        targetSets: 1,
        targetRepsMin: 10,
        targetRepsMax: 10,
        targetRir: null,
      }),
      suggestedLoadKg: 60,
    },
  ],
});

const startPlanned = async () => {
  await tap(`training-planned-${planned.id}-start`);
  await screen.findByTestId("training-session-title");
};

const start = async (
  memory: Pick<ReturnType<typeof trainingInMemory>, "training">,
  feedback = recordingHaptics(),
) => {
  renderWithHaptics(
    <Training />,
    clientsWith({}, noDiagnostics, memory.training),
    feedback.haptics,
  );
  await startPlanned();

  return feedback.felt;
};

const valueOf = (testID: string) => screen.getByTestId(testID).getAttribute("value");

describe("ActiveWorkoutScreen", () => {
  it("shows the target and numbers the Working Sets apart from the Warm-up Sets", async () => {
    await start(trainingInMemory({ plannedWorkouts: [planned] }));

    expect(textOf("training-session-title")).toBe("Góra A");
    expect(textOf("training-session-elapsed")).toMatch(/^00:0\d$/);
    expect(textOf("training-exercise-1-target")).toBe("8–12 powt. · przerwa 120 s");
    expect(textOf("training-exercise-2-target")).toBe("10 powt.");
    expect(textOf("training-set-1-1-tile")).toBe("R");
    expect(textOf("training-set-1-2-tile")).toBe("1");
    expect(textOf("training-set-1-3-tile")).toBe("2");
  });

  it("goes back to the tabs with the workout running and returns from the banner", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [planned] });

    await start(memory);
    await tap("training-set-1-2-tile");
    await tap("training-session-minimize");

    await waitFor(() => expect(screen.queryByTestId("training-session")).toBeNull());
    expect(textOf("training-resume-title")).toBe("Trwa trening · 1 seria");
    expect(textOf("training-resume-workout")).toBe("Góra A");

    await tap("training-resume");
    expect((await screen.findByTestId("training-set-1-2-tile")).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("keeps the running workout when another one is started", async () => {
    await start(trainingInMemory({ plannedWorkouts: [planned] }));
    await tap("training-set-1-2-tile");
    await tap("training-session-minimize");
    await waitFor(() => expect(screen.queryByTestId("training-session")).toBeNull());
    await tap("training-ad-hoc-start");

    expect(await screen.findByTestId("training-session-start-refused")).toBeTruthy();
    expect(textOf("training-session-title")).toBe("Góra A");
    expect(screen.getByTestId("training-set-1-2-tile").getAttribute("aria-checked")).toBe("true");
  });

  it("keeps a Set confirmed while its Load stays valid and takes the rest away with Pomiń", async () => {
    await start(trainingInMemory({ plannedWorkouts: [planned] }));
    expect(screen.queryByTestId("training-rest")).toBeNull();

    await tap("training-set-1-2-tile");
    expect(textOf("training-rest-left")).toMatch(/^(02:00|01:5\d)$/);
    await tap("training-rest-more");
    expect(textOf("training-rest-left")).toMatch(/^02:(0\d|1[0-5])$/);

    type("training-set-1-2-load", "82,5");
    expect(screen.getByTestId("training-set-1-2-tile").getAttribute("aria-checked")).toBe("true");
    type("training-set-1-2-load", "");
    expect(screen.getByTestId("training-set-1-2-tile").getAttribute("aria-checked")).toBe("false");

    await tap("training-rest-skip");
    expect(screen.queryByTestId("training-rest")).toBeNull();
  });

  it.effect("counts the rest down, then says it is over once and clears it", () =>
    Effect.gen(function* () {
      const services = yield* Effect.context<never>();
      const { felt, haptics } = recordingHaptics();

      const passing = (duration: Duration.Input) =>
        Effect.gen(function* () {
          yield* TestClock.adjust(duration);
          yield* Effect.promise(() => act(async () => undefined));
        });

      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.nowUnsafe()));
      renderWithHaptics(
        <Training />,
        Layer.mergeAll(
          Layer.succeedContext(services),
          clientsWith({}, noDiagnostics, trainingInMemory({ plannedWorkouts: [planned] }).training),
        ),
        haptics,
      );
      yield* Effect.promise(startPlanned);
      yield* Effect.promise(() => tap("training-set-2-1-tile"));
      yield* passing("60 seconds");
      assert.match(textOf("training-rest-left") ?? "", /^00:3\d$/);
      assert.match(textOf("training-session-elapsed") ?? "", /^(00:5\d|01:00)$/);
      assert.notInclude(felt, "success");

      yield* passing("60 seconds");
      assert.isNull(screen.queryByTestId("training-rest"));
      assert.lengthOf(
        felt.filter((feeling) => feeling === "success"),
        1,
      );
    }),
  );

  it("sets and clears the RIR and turns a Set into a warm-up under its options", async () => {
    await start(trainingInMemory({ plannedWorkouts: [planned] }));

    await tap("training-set-1-2-more");
    await tap("training-set-1-2-rir-1.5");
    expect(textOf("training-set-1-2-rir-value")).toBe("RIR 1,5");
    await tap("training-set-1-2-rir-1.5");
    expect(screen.queryByTestId("training-set-1-2-rir-value")).toBeNull();

    await tap("training-set-1-2-warm-up");
    expect(textOf("training-set-1-2-tile")).toBe("R");
    expect(textOf("training-set-1-3-tile")).toBe("1");
    await tap("training-set-1-2-remove");
    expect(textOf("training-set-1-2-tile")).toBe("1");
  });

  it("moves an Exercise and removes one after a question", async () => {
    await start(trainingInMemory({ plannedWorkouts: [planned] }));

    await tap("training-exercise-2-up");
    expect(textOf("training-exercise-1-name")).toBe(row.name);

    await tap("training-exercise-1-remove");
    await tap("training-exercise-1-remove-cancel");
    expect(textOf("training-exercise-1-name")).toBe(row.name);
    await tap("training-exercise-1-remove");
    await tap("training-exercise-1-remove-confirm");
    expect(textOf("training-exercise-1-name")).toBe(bench.name);
    expect(screen.queryByTestId("training-exercise-2")).toBeNull();
  });

  it("offers another try when the Previous Performance cannot be read", async () => {
    let reachable = false;

    const previous = new PreviousPerformance({
      exerciseId: bench.id,
      strengthSessionId: StrengthSessionId.make("00000000-0000-4000-a000-000000000009"),
      day: Day.make("2026-12-02"),
      sets: [{ kind: "working", load: 77.5, reps: 9, rir: null }],
      topE1rm: 100.8,
    });

    const memory = trainingInMemory({ plannedWorkouts: [planned], previous: [previous] });
    const read = memory.training.getPreviousPerformance;

    await start({
      training: {
        ...memory.training,
        getPreviousPerformance: (exerciseId) =>
          Effect.suspend(() =>
            reachable && read !== undefined
              ? read(exerciseId)
              : Effect.fail(new TrainingUnavailableError({ reason: "offline" })),
          ),
      },
    });
    await screen.findByTestId("training-exercise-1-previous-retry");
    expect(textOf("training-exercise-1-previous")).toBe("Brak poprzedniego wyniku.");

    reachable = true;
    await tap("training-exercise-1-previous-retry");
    expect(await screen.findByText("Poprzednio 2 gru: 77,5 × 9")).toBeTruthy();
  });

  it("logs the Perceived Exertion, the note and an added Exercise", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [planned] });

    await start(memory);
    await tap("training-session-add-exercise");
    await tap(`training-picker-${squat.id}`);
    type("training-set-3-1-load", "100");
    type("training-set-3-1-reps", "5");
    await tap("training-set-3-1-tile");
    await tap("training-session-rpe-9");
    await tap("training-session-rpe-9");
    await tap("training-session-rpe-8");
    type("training-session-note", " Dobry dzień ");
    await tap("training-session-finish");

    expect(memory.logged).toMatchObject([
      {
        plannedWorkoutId: planned.id,
        perceivedExertion: 8,
        note: "Dobry dzień",
        exercises: [{ exerciseId: squat.id, sets: [{ load: 100, reps: 5 }] }],
      },
    ]);
    expect(await screen.findByTestId("training-saved")).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("training-session")).toBeNull());
  });

  it("asks about filled Sets that are not confirmed, then saves only the confirmed", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [planned] });

    await start(memory);
    await tap("training-set-1-2-tile");
    type("training-set-1-3-reps", "9");
    type("training-set-2-1-reps", "10");
    await tap("training-session-finish");

    expect(textOf("training-session-unconfirmed-count")).toBe(
      "2 wypełnione serie nie są potwierdzone",
    );
    expect(memory.logged).toStrictEqual([]);
    await tap("training-session-unconfirmed-back");
    expect(screen.queryByTestId("training-session-unconfirmed")).toBeNull();

    await tap("training-session-finish");
    expect(textOf("training-session-save-confirmed")).toBe("Zapisz tylko potwierdzone (1)");
    await tap("training-session-save-confirmed");
    expect(memory.logged).toMatchObject([
      { exercises: [{ exerciseId: bench.id, sets: [{ load: 80, reps: 8 }] }] },
    ]);
  });

  it("confirms every filled Set and saves them all", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [planned] });

    await start(memory);
    type("training-set-1-2-reps", "9");
    type("training-set-2-1-reps", "10");
    await tap("training-session-finish");
    expect(screen.queryByTestId("training-session-save-confirmed")).toBeNull();
    await tap("training-session-confirm-all");

    expect(memory.logged).toMatchObject([
      {
        exercises: [
          { exerciseId: bench.id, sets: [{ load: 80, reps: 9 }] },
          { exerciseId: row.id, sets: [{ load: 60, reps: 10 }] },
        ],
      },
    ]);
  });

  it("keeps the workout on the screen when saving fails", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [planned] });

    const felt = await start({
      training: {
        ...memory.training,
        logStrengthSession: () =>
          Effect.fail(new TrainingUnavailableError({ reason: "connection refused" })),
      },
    });

    await tap("training-set-1-2-tile");
    await tap("training-session-finish");

    expect(textOf("training-session-notice")).toBe(
      "Nie udało się zapisać: brak połączenia z serwerem.",
    );
    expect(felt.at(-1)).toBe("failure");
    expect(valueOf("training-set-1-2-load")).toBe("80");
  });
});
