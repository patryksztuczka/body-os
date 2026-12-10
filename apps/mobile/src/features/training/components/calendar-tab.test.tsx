import { RecurrenceGroupId } from "@body-os/domain/training/planned-workout";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { WorkoutSyncAuthError } from "@body-os/domain/training/training.errors";
import { screen, waitFor } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import { longDayLabel, shiftDay, shiftMonth, weekStartOf } from "../calendar.ts";
import {
  bench,
  plannedWorkoutOf,
  pullUp,
  squat,
  strengthSessionOf,
  templateOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";

const today = dayOf(localNow());

const benchTarget = TemplateExercise.make({
  exerciseId: bench.id,
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 12,
  targetRir: 2,
});

const upper = templateOf("00000000-0000-4000-9000-000000000009", {
  name: TemplateName.make("Góra A"),
  exercises: [benchTarget],
});

const workout = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
  day: today,
  title: "Góra A",
  exercises: [{ ...benchTarget, suggestedLoadKg: 82.5 }],
});

const weekly = plannedWorkoutOf("00000000-0000-4000-b000-000000000002", {
  day: today,
  title: "Nogi",
  recurrenceGroupId: RecurrenceGroupId.make("00000000-0000-4000-8000-0000000000c1"),
  recurrencePattern: "weekly",
  recurrenceUntil: shiftDay(today, 28),
  exercises: [{ ...benchTarget, suggestedLoadKg: null }],
});

const card = ({ id }: PlannedWorkout) => `training-planned-${id}`;

const benchAt80 = strengthSessionOf("00000000-0000-4000-a000-000000000021", {
  day: today,
  titleSnapshot: workout.title,
  perceivedExertion: 8,
  exercises: [{ exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: 2 }] }],
});

const renderCalendar = (memory: Pick<ReturnType<typeof trainingInMemory>, "training">) =>
  renderWithHaptics(<Training />, clientsWith({}, noDiagnostics, memory.training));

describe("CalendarTab", () => {
  it("shows the day's Planned Workout, points out a heavier Load and starts it on the phone", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [workout], sessions: [benchAt80] });

    renderCalendar(memory);

    expect((await screen.findByTestId(`${card(workout)}-title`)).textContent).toBe("Góra A");
    expect(textOf(`${card(workout)}-badge-1`)).toBe("Do wysłania");
    expect(screen.getByText("3 × 8–12")).toBeTruthy();
    expect((await screen.findByTestId(`${card(workout)}-exercise-1-load-up`)).textContent).toBe(
      "82,5\u00A0kg",
    );
    expect(await screen.findByTestId(`training-day-${today}-waiting`)).toBeTruthy();
    expect(textOf(`training-recent-${benchAt80.id}-rpe`)).toBe("RPE 8");

    await tap(`${card(workout)}-start`);

    expect(textOf("training-session-title")).toBe("Góra A");
    expect(screen.getByTestId("training-set-1-1-load")).toHaveProperty("value", "82,5");
  });

  it("suggests no Load for a workout that is done", async () => {
    const done = plannedWorkoutOf("00000000-0000-4000-b000-000000000003", {
      day: today,
      title: "Góra A",
      status: "completed",
      exercises: [{ ...benchTarget, suggestedLoadKg: 82.5 }],
    });

    renderCalendar(trainingInMemory({ plannedWorkouts: [done] }));

    expect((await screen.findByTestId(`${card(done)}-badge-1`)).textContent).toBe("Zrobiony");
    expect(screen.queryByTestId(`${card(done)}-exercise-1-load`)).toBeNull();
    expect(screen.queryByTestId(`${card(done)}-start`)).toBeNull();
  });

  it("asks for the Weekly Volume by the Monday of the selected day", async () => {
    const memory = trainingInMemory();

    renderCalendar(memory);
    await screen.findByTestId("training-volume");
    await tap("training-calendar-previous");

    const before = weekStartOf(shiftDay(today, -7));

    await waitFor(() => expect(memory.loadDays).toContain(before));
    expect(memory.loadDays.every((day) => day === weekStartOf(day))).toBe(true);
    expect(
      screen.getByTestId(`training-day-${shiftDay(today, -7)}`).getAttribute("aria-selected"),
    ).toBe("true");

    await tap("training-calendar-today");
    expect(screen.getByTestId(`training-day-${today}`).getAttribute("aria-selected")).toBe("true");
  });

  it("opens into a month, whose arrows move by a month", async () => {
    renderCalendar(trainingInMemory());
    await tap("training-calendar-month");

    expect(screen.getByTestId("training-calendar-legend")).toBeTruthy();
    await tap("training-calendar-next");
    expect(
      screen.getByTestId(`training-day-${shiftMonth(today, 1)}`).getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("sends a waiting workout to the watch", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [workout] });

    renderCalendar(memory);
    await tap(`${card(workout)}-send`);

    expect(memory.pushed).toStrictEqual([{ day: today }]);
    expect(textOf(`${card(workout)}-status`)).toBe("Trening jest na zegarku.");
    await waitFor(() => expect(textOf(`${card(workout)}-badge-1`)).toBe("Na zegarku"));
    expect(screen.queryByTestId(`${card(workout)}-send`)).toBeNull();
  });

  it("says in Polish that Garmin wants a new sign-in", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [workout] });

    renderCalendar({
      training: {
        ...memory.training,
        pushWorkoutsToWatch: () => Effect.fail(new WorkoutSyncAuthError({ reason: "HTTP 401" })),
      },
    });
    await tap(`${card(workout)}-send`);

    expect(textOf(`${card(workout)}-status`)).toBe(
      "Synchronizacja nieudana: Garmin wymaga ponownego zalogowania.",
    );
  });

  it("plans a repeated workout from a Template on the selected day", async () => {
    const memory = trainingInMemory({ templates: [upper] });
    const tomorrow = shiftDay(today, 1);

    renderCalendar(memory);
    await tap("training-day-plan");
    await tap("training-plan-save");
    expect(textOf("training-plan-notice")).toBe("Podaj nazwę i dodaj co najmniej jedno ćwiczenie.");

    await tap(`training-plan-template-${upper.id}`);
    await tap("training-plan-day-next");
    await tap("training-plan-repeat-weekly");
    await tap("training-plan-until-4");
    expect(textOf("training-plan-until")).toBe(longDayLabel(shiftDay(tomorrow, 21)));
    await tap("training-plan-save");

    expect(memory.planned).toStrictEqual([
      {
        day: tomorrow,
        title: "Góra A",
        templateId: upper.id,
        exercises: [benchTarget],
        repeat: { pattern: "weekly", until: shiftDay(tomorrow, 21) },
      },
    ]);
    expect(await screen.findByText("Start na telefonie")).toBeTruthy();
    expect(screen.getByTestId(`training-day-${tomorrow}`).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("moves the end of a repeat with the first day until an end day is picked", async () => {
    const memory = trainingInMemory({ templates: [upper] });

    renderCalendar(memory);
    await tap("training-day-plan");
    await tap(`training-plan-template-${upper.id}`);
    await tap("training-plan-repeat-weekly");
    expect(textOf("training-plan-until")).toBe(longDayLabel(shiftDay(today, 49)));
    await tap("training-plan-day-week-later");
    expect(textOf("training-plan-until")).toBe(longDayLabel(shiftDay(today, 56)));

    await tap("training-plan-until-next");
    expect(screen.getByTestId("training-plan-until-8").getAttribute("aria-checked")).toBe("false");
    await tap("training-plan-day-today");
    await tap("training-plan-save");

    expect(memory.planned).toMatchObject([
      { day: today, repeat: { pattern: "weekly", until: shiftDay(today, 57) } },
    ]);
  });

  it("refuses a repeat longer than a year", async () => {
    const memory = trainingInMemory({ templates: [upper] });

    renderCalendar(memory);
    await tap("training-day-plan");
    await tap(`training-plan-template-${upper.id}`);
    await tap("training-plan-repeat-weekly");
    await tap("training-plan-until-12");

    for (let week = 12; week <= 53; week += 1) await tap("training-plan-until-week-later");

    await tap("training-plan-save");
    expect(textOf("training-plan-notice")).toBe(
      "Powtarzaj najwyżej przez rok od pierwszego treningu.",
    );
    expect(memory.planned).toStrictEqual([]);
  });

  it("starts from nothing after Od zera and keeps what is typed then", async () => {
    renderCalendar(trainingInMemory({ templates: [upper] }));
    await tap("training-day-plan");
    await tap(`training-plan-template-${upper.id}`);
    expect(screen.getByTestId("training-plan-exercise-1-open")).toBeTruthy();

    await tap("training-plan-from-scratch");
    expect(screen.getByTestId("training-plan-title")).toHaveProperty("value", "");
    expect(screen.queryByTestId("training-plan-exercise-1-open")).toBeNull();

    type("training-plan-title", "Nogi");
    await tap("training-plan-from-scratch");
    expect(screen.getByTestId("training-plan-title")).toHaveProperty("value", "Nogi");
  });

  it("names bodyweight instead of 0 kg and adds the extra Load to it", async () => {
    const pullUps = { ...benchTarget, exerciseId: pullUp.id };

    const bodyweight = plannedWorkoutOf("00000000-0000-4000-b000-000000000004", {
      day: today,
      title: "Plecy",
      exercises: [
        { ...pullUps, suggestedLoadKg: 0 },
        { ...pullUps, suggestedLoadKg: 10 },
      ],
    });

    renderCalendar(trainingInMemory({ exercises: [pullUp], plannedWorkouts: [bodyweight] }));

    expect((await screen.findByTestId(`${card(bodyweight)}-exercise-1-load`)).textContent).toBe(
      "Masa ciała",
    );
    expect(textOf(`${card(bodyweight)}-exercise-2-load`)).toBe("+10\u00A0kg");
  });

  it("plans a workout from scratch with Exercises from the picker", async () => {
    const memory = trainingInMemory({ templates: [upper] });

    renderCalendar(memory);
    await tap("training-day-plan");
    await tap("training-plan-from-scratch");
    type("training-plan-title", "Nogi");
    await tap("training-plan-add");
    await tap(`training-picker-${squat.id}`);
    await tap("training-picker-add");
    await tap("training-plan-save");

    expect(memory.planned).toMatchObject([
      { day: today, title: "Nogi", templateId: undefined, exercises: [{ exerciseId: squat.id }] },
    ]);
  });

  it("moves this and the following workouts of a series", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [weekly] });

    renderCalendar(memory);
    await tap(`${card(weekly)}-options`);
    await tap("training-day-actions-move");
    await tap("training-day-actions-day-next");
    await tap("training-day-actions-scope-following");
    await tap("training-day-actions-submit");

    expect(memory.moved).toStrictEqual([
      { id: weekly.id, day: shiftDay(today, 1), scope: "following" },
    ]);
    await waitFor(() => expect(screen.queryByTestId("training-day-actions-sheet")).toBeNull());
    expect((await screen.findByTestId(`${card(weekly)}-title`)).textContent).toBe("Nogi");
  });

  it("edits one day's Exercises without asking about a series it is not part of", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [workout] });

    renderCalendar(memory);
    await tap(`${card(workout)}-options`);
    await tap("training-day-actions-edit");
    expect(screen.queryByTestId("training-day-actions-scope")).toBeNull();

    await tap("training-day-actions-exercise-1-open");
    await tap("training-day-actions-exercise-1-sets-less");
    await tap("training-day-actions-submit");

    expect(memory.changed).toMatchObject([
      {
        id: workout.id,
        title: "Góra A",
        scope: "single",
        exercises: [{ exerciseId: bench.id, targetSets: 2 }],
      },
    ]);
  });

  it("skips a workout, brings it back, lightens it and removes it", async () => {
    const memory = trainingInMemory({ plannedWorkouts: [workout] });

    renderCalendar(memory);
    await tap(`${card(workout)}-options`);
    await tap("training-day-actions-skip");
    await waitFor(() => expect(textOf(`${card(workout)}-badge-1`)).toBe("Pominięty"));
    expect(screen.queryByTestId(`${card(workout)}-start`)).toBeNull();

    await tap(`${card(workout)}-options`);
    await tap("training-day-actions-restore");
    await waitFor(() => expect(textOf(`${card(workout)}-badge-1`)).toBe("Do wysłania"));
    expect(memory.changed.map(({ status, scope }) => [status, scope])).toStrictEqual([
      ["skipped", undefined],
      ["planned", undefined],
    ]);

    await tap(`${card(workout)}-options`);
    await tap("training-day-actions-lighter");
    expect(memory.adjusted).toStrictEqual([workout.id]);
    await waitFor(() => expect(textOf(`${card(workout)}-badge-2`)).toBe("Wariant lżejszy"));

    await tap(`${card(workout)}-options`);
    await tap("training-day-actions-remove");
    expect(memory.removed).toStrictEqual([]);
    await tap("training-day-actions-submit");
    expect(memory.removed).toStrictEqual([{ id: workout.id, scope: "single" }]);
    expect(await screen.findByTestId("training-day-empty")).toBeTruthy();
  });
});
