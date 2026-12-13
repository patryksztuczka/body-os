import { TelemetryUnavailableError } from "@body-os/client-runtime/telemetry";
import type { TelemetryClientApi } from "@body-os/client-runtime/telemetry";
import { RecurrenceGroupId, WorkoutTitle } from "@body-os/domain/training/planned-workout";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import { DraftIssue } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { WorkoutSyncAuthError } from "@body-os/domain/training/training.errors";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { dayOf, localNow } from "../../../shared/local-now.ts";
import { clientsWith, noDiagnostics, noTelemetry } from "../../../test/clients.ts";
import { renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import { longDayLabel, monthRangeOf, shiftDay, shiftMonth, weekStartOf } from "../calendar.ts";
import {
  activityOf,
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

const renderCalendar = (
  memory: Pick<ReturnType<typeof trainingInMemory>, "training">,
  telemetry: Partial<TelemetryClientApi> = noTelemetry,
) =>
  renderWithHaptics(
    <Training />,
    clientsWith({}, noDiagnostics, memory.training, undefined, undefined, telemetry),
  );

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
    expect(screen.queryByTestId("training-day-actions")).toBeNull();
    expect(screen.getByTestId("training-day-plan")).toBeTruthy();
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

  it("shows a DayDraftCard on a day with a watch draft and opens WorkoutDraftReview", async () => {
    const yesterday = shiftDay(today, -1);

    const draftToday = strengthSessionOf("00000000-0000-4000-a000-000000000051", {
      day: today,
      exercises: [],
      status: "draft",
      source: "garmin",
      titleSnapshot: WorkoutTitle.make("Góra A"),
      draftReview: {
        detectedExercises: [
          {
            position: 0,
            garminCategory: null,
            garminExerciseName: null,
            exerciseId: bench.id,
            sets: [
              { kind: "working", load: 80, reps: 8, rir: null },
              { kind: "working", load: 0, reps: 8, rir: null },
            ],
          },
        ],
        issues: [DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 2 })],
      },
    });

    const draftReady = strengthSessionOf("00000000-0000-4000-a000-000000000052", {
      day: yesterday,
      exercises: [],
      status: "draft",
      source: "garmin",
      draftReview: {
        detectedExercises: [
          {
            position: 0,
            garminCategory: null,
            garminExerciseName: null,
            exerciseId: squat.id,
            sets: [{ kind: "working", load: 100, reps: 5, rir: null }],
          },
        ],
        issues: [],
      },
    });

    renderCalendar(trainingInMemory({ drafts: [draftToday, draftReady] }));

    const draftCard = await screen.findByTestId(`training-day-draft-${draftToday.id}`);

    expect(screen.queryByTestId("training-day-empty")).toBeNull();
    expect(screen.queryByTestId("training-day-actions")).toBeNull();
    expect(textOf(`training-day-draft-${draftToday.id}-title`)).toBe("Góra A");
    expect(within(draftCard).getByText("1 rzecz do sprawdzenia")).toBeTruthy();
    expect(within(draftCard).getByText("Ćwiczenia: 1 · Serie: 2")).toBeTruthy();
    expect(screen.getByTestId(`training-day-${today}-draft`)).toBeTruthy();

    await tap(`training-day-draft-${draftToday.id}-open`);
    expect((await screen.findByTestId("training-draft-review-title")).textContent).toBe("Góra A");
    await tap("training-draft-review-back");

    await tap(`training-day-${yesterday}`);

    const readyCard = await screen.findByTestId(`training-day-draft-${draftReady.id}`);

    expect(within(readyCard).getByText("Gotowy do potwierdzenia")).toBeTruthy();
  });

  it("shows a DaySessionCard for a confirmed session, avoids duplicating linked planned workouts, and opens detail", async () => {
    const linked = strengthSessionOf("00000000-0000-4000-a000-000000000061", {
      day: today,
      titleSnapshot: WorkoutTitle.make("Góra A"),
      plannedWorkoutId: workout.id,
      exercises: [{ exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: 2 }] }],
    });

    const completed = plannedWorkoutOf(workout.id, {
      day: today,
      title: "Góra A",
      status: "completed",
      exercises: [{ ...benchTarget, suggestedLoadKg: 82.5 }],
    });

    renderCalendar(trainingInMemory({ plannedWorkouts: [completed], sessions: [linked] }));

    expect(await screen.findByTestId(`training-planned-${completed.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`training-day-session-${linked.id}`)).toBeNull();
    cleanup();

    renderCalendar(trainingInMemory({ sessions: [benchAt80] }));

    const sessionCard = await screen.findByTestId(`training-day-session-${benchAt80.id}`);

    expect(screen.queryByTestId("training-day-empty")).toBeNull();
    expect(screen.queryByTestId("training-day-actions")).toBeNull();
    expect(textOf(`training-day-session-${benchAt80.id}-title`)).toBe("Góra A");
    expect(within(sessionCard).getByText("Zrobiony")).toBeTruthy();
    expect(within(sessionCard).getByText("RPE 8")).toBeTruthy();
    expect(within(sessionCard).getByText("Ćwiczenia: 1 · Serie robocze: 1")).toBeTruthy();

    await tap(`training-day-session-${benchAt80.id}-open`);
    expect((await screen.findByTestId("training-session-detail-title")).textContent).toBe("Góra A");
  });

  it("hides RecentSessionsCard on an empty week and links the empty volume strip to pending drafts", async () => {
    renderCalendar(trainingInMemory());

    expect((await screen.findByTestId("training-volume-empty")).textContent).toBe(
      "W tym tygodniu nie ma jeszcze serii roboczych.",
    );
    expect(screen.queryByTestId("training-recent")).toBeNull();
    expect(screen.queryByTestId("training-week-empty-drafts")).toBeNull();
    cleanup();

    const older = strengthSessionOf("00000000-0000-4000-a000-000000000071", {
      day: shiftDay(today, -3),
      exercises: [],
      status: "draft",
      titleSnapshot: WorkoutTitle.make("Nogi"),
    });

    const newer = strengthSessionOf("00000000-0000-4000-a000-000000000072", {
      day: shiftDay(today, -1),
      exercises: [],
      status: "draft",
      titleSnapshot: WorkoutTitle.make("Góra B"),
    });

    renderCalendar(trainingInMemory({ drafts: [older, newer] }));

    expect((await screen.findByTestId("training-volume-empty")).textContent).toBe(
      "Ten tydzień: 0 potwierdzonych serii · czekają 2 szkice",
    );
    expect(screen.queryByTestId("training-recent")).toBeNull();

    await tap("training-week-empty-drafts");
    expect((await screen.findByTestId("training-draft-review-title")).textContent).toBe("Góra B");
  });

  it("shows 2-letter Polish weekdays in the week strip", async () => {
    renderCalendar(trainingInMemory());

    const calendar = await screen.findByTestId("training-calendar");

    for (const label of ["pn", "wt", "śr", "cz", "pt", "so", "nd"]) {
      expect(within(calendar).getByText(label)).toBeTruthy();
    }
  });

  it("starts directly without a plan when there are no Templates, and opens the start sheet when Templates exist", async () => {
    renderCalendar(trainingInMemory());
    await screen.findByTestId("training-day-empty");
    expect(textOf("training-ad-hoc-start")).toBe("Rozpocznij trening");
    expect(screen.queryByTestId("training-day-start")).toBeNull();

    await tap("training-ad-hoc-start");
    expect(textOf("training-session-title")).toBe("Trening bez planu");
    cleanup();

    renderCalendar(trainingInMemory({ templates: [upper] }));
    await screen.findByTestId("training-day-empty");
    expect(textOf("training-day-start")).toBe("Rozpocznij trening");

    await tap("training-day-start");
    expect(await screen.findByTestId("training-start-sheet")).toBeTruthy();
    await tap(`training-start-template-${upper.id}`);
    expect(textOf("training-session-title")).toBe("Góra A");
    cleanup();

    renderCalendar(trainingInMemory({ templates: [upper] }));
    await screen.findByTestId("training-day-empty");
    await tap("training-day-start");
    await tap("training-ad-hoc-start");
    expect(textOf("training-session-title")).toBe("Trening bez planu");
  });

  it("sums the day's run and walk from the watch in one card and leaves out a strength Activity", async () => {
    const run = activityOf("00000000-0000-4000-8000-0000000000d1", {
      day: today,
      activityType: "running",
      name: "Wieczorne bieganie",
      startedAt: DateTime.makeUnsafe(`${today}T09:05:00.000Z`),
      durationSeconds: 2_520,
      distanceMeters: 7_030,
      averageHeartRate: 147.6,
      trainingLoad: 96.4,
      calories: 560,
      hrZone1Seconds: 200,
      hrZone2Seconds: 900,
      hrZone3Seconds: 600,
      hrZone4Seconds: 300,
    });

    const walk = activityOf("00000000-0000-4000-8000-0000000000d3", {
      day: today,
      activityType: "walking",
      startedAt: DateTime.makeUnsafe(`${today}T11:30:00.000Z`),
      durationSeconds: 3_300,
      distanceMeters: 4_300,
      averageHeartRate: 98,
      trainingLoad: 12,
      calories: 930,
    });

    const lifting = activityOf("00000000-0000-4000-8000-0000000000d2", {
      day: today,
      activityType: "strength_training",
    });

    const requested: Array<{ readonly from: string; readonly to: string }> = [];

    renderCalendar(trainingInMemory(), {
      ...noTelemetry,
      listActivities: (range) => {
        requested.push(range);

        return Effect.succeed([walk, lifting, run]);
      },
    });

    const movement = await screen.findByTestId("training-day-movement");
    const runRow = `training-day-activity-${run.id}`;
    const walkRow = `training-day-activity-${walk.id}`;

    expect(screen.getAllByTestId("training-day-movement")).toHaveLength(1);
    expect(textOf("training-day-movement-title")).toBe("2 aktywności · 1 h 37 min");
    expect(textOf("training-day-movement-distance")).toBe("11,3km");
    expect(textOf("training-day-movement-load")).toBe("108obciążenie");
    expect(textOf("training-day-movement-calories")).toBe("1\u00a0490kcal");
    expect(
      within(movement)
        .getAllByRole("button")
        .map((row) => row.dataset["testid"]),
    ).toStrictEqual([runRow, walkRow]);
    expect(textOf(`${runRow}-title`)).toBe("Bieg");
    expect(textOf(`${runRow}-primary`)).toBe("7,0 km");
    expect(textOf(`${runRow}-secondary`)).toBe("5:58 /km");
    expect(textOf(`${walkRow}-primary`)).toBe("4,3 km");
    expect(textOf(`${walkRow}-secondary`)).toBe("12:47 /km");
    expect(screen.queryByTestId(`training-day-activity-${lifting.id}`)).toBeNull();
    expect(screen.queryByTestId(`${runRow}-details`)).toBeNull();
    expect(screen.getByTestId("training-day-empty")).toBeTruthy();
    expect(screen.getByTestId("training-ad-hoc-start")).toBeTruthy();
    expect(screen.getByTestId(`training-day-${today}-activity`)).toBeTruthy();
    expect(requested).toContainEqual(monthRangeOf(today));

    await tap(runRow);

    expect(textOf(`${runRow}-details-name`)).toBe("Wieczorne bieganie");
    expect(textOf(`${runRow}-details-heart-rate`)).toBe("148tętno śr.");
    expect(textOf(`${runRow}-details-load`)).toBe("96obciążenie");
    expect(textOf(`${runRow}-details-calories`)).toBe("560kcal");
    expect(screen.getByTestId(`${runRow}-details-zones`).getAttribute("aria-label")).toBe(
      "Czas w strefach tętna: strefa 1: 3 min, strefa 2: 15 min, strefa 3: 10 min, strefa 4: 5 min, strefa 5: 0 min",
    );

    await tap(walkRow);

    expect(screen.queryByTestId(`${runRow}-details`)).toBeNull();
    expect(screen.getByTestId(`${walkRow}-details`)).toBeTruthy();
    expect(screen.queryByTestId(`${walkRow}-details-zones`)).toBeNull();

    await tap(walkRow);

    expect(screen.queryByTestId(`${walkRow}-details`)).toBeNull();
  });

  it("keeps the day usable when the watch's Activities cannot be read", async () => {
    renderCalendar(trainingInMemory(), {
      ...noTelemetry,
      listActivities: () => Effect.fail(new TelemetryUnavailableError({ reason: "offline" })),
    });

    expect(await screen.findByTestId("training-day-empty")).toBeTruthy();
    expect(screen.queryByTestId(`training-day-${today}-activity`)).toBeNull();
  });
});
