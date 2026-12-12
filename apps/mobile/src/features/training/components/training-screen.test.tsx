import { Connectivity } from "@body-os/client-runtime/connectivity";
import type { DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import { TrainingUnavailableError } from "@body-os/client-runtime/training";
import { Day } from "@body-os/domain/telemetry/day";
import { DraftIssue, StrengthSessionId } from "@body-os/domain/training/strength-session";
import { TemplateExercise, TemplateName } from "@body-os/domain/training/template";
import { PreviousPerformance } from "@body-os/domain/training/training-load";
import { useAtomMount } from "@effect/atom-react";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { DateTime, Effect, Layer, Stream, SubscriptionRef } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { HapticFeedback } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { recordingAlerts } from "../../../test/alerts.ts";
import { clientsWith, noDiagnostics } from "../../../test/clients.ts";
import { recordingHaptics, renderWithHaptics, tap, textOf, type } from "../../../test/interact.tsx";
import { TrainingLocalStore } from "../api/training-sqlite.ts";
import { sessionUploadSync } from "../api/training-storage.atoms.ts";
import { layerWithTrainingStorage } from "../api/training-storage.ts";
import {
  bench,
  cockpit,
  plannedWorkoutOf,
  row,
  squat,
  strengthSessionOf,
  templateOf,
  trainingInMemory,
} from "../testing/training-in-memory.ts";
import { Training } from "../testing/training-stack.tsx";
import { layerMemory } from "../testing/training-storage-in-memory.ts";

const benchTarget = TemplateExercise.make({
  exerciseId: bench.id,
  targetSets: 2,
  targetRepsMin: 6,
  targetRepsMax: 8,
  targetRir: 2,
});

const upper = templateOf("00000000-0000-4000-9000-000000000009", {
  name: TemplateName.make("Góra A"),
  exercises: [benchTarget],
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

const renderTraining = (
  memory: Pick<ReturnType<typeof trainingInMemory>, "training">,
  {
    haptics,
    getDailyCockpit = () => Effect.succeed(cockpit()),
  }: {
    readonly haptics?: HapticFeedback;
    readonly getDailyCockpit?: DiagnosticsClientApi["getDailyCockpit"];
  } = {},
) =>
  renderWithHaptics(
    <Training />,
    clientsWith({}, { ...noDiagnostics, getDailyCockpit }, memory.training),
    haptics,
  );

const openLibrary = () => tap("training-tabs-library");

describe("TrainingScreen", () => {
  it("shows the recovery signal, an empty day and week, and no Templates yet", async () => {
    const asked: Array<Day> = [];

    renderTraining(trainingInMemory(), {
      getDailyCockpit: (day) => {
        asked.push(day);

        return Effect.succeed(
          cockpit({
            severity: "watch",
            headline: "Blokada nocnej regeneracji",
            recommendation: "Połóż się dziś wcześniej.",
          }),
        );
      },
    });

    expect(await screen.findByTestId("training-recovery-watch")).toBeTruthy();
    expect(asked).toStrictEqual([dayOf(localNow())]);
    expect(screen.getByTestId("training-recovery-title").textContent).toBe(
      "Blokada nocnej regeneracji",
    );
    expect(screen.getByText("Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych.")).toBeTruthy();
    expect(screen.getByText("Połóż się dziś wcześniej.")).toBeTruthy();
    expect(await screen.findByTestId("training-day-empty")).toBeTruthy();
    expect(await screen.findByTestId("training-volume-empty")).toBeTruthy();
    expect(screen.queryByTestId("training-recent")).toBeNull();
    expect(screen.queryByTestId("training-sync-draft-count")).toBeNull();
    expect(screen.queryByTestId("training-recovery-adjust")).toBeNull();

    await openLibrary();
    expect(await screen.findByTestId("training-library")).toBeTruthy();
    expect(await screen.findByTestId("training-templates-empty")).toBeTruthy();
    expect(screen.getByTestId("training-exercises")).toBeTruthy();
  });

  it("stays quiet when the watch has no data for today", async () => {
    renderTraining(trainingInMemory(), {
      getDailyCockpit: () => Effect.succeed(cockpit({ hasTelemetry: false })),
    });

    expect(await screen.findByTestId("training-recovery-quiet")).toBeTruthy();
    expect(
      screen.getByText("Brak danych z zegarka na dziś. Trenuj według samopoczucia."),
    ).toBeTruthy();
  });

  it("holds the recovery banner's place while the Daily Cockpit loads", async () => {
    renderTraining(trainingInMemory(), { getDailyCockpit: () => Effect.never });

    expect(await screen.findByTestId("training-day-empty")).toBeTruthy();
    expect(screen.getByTestId("training-recovery-loading")).toBeTruthy();
    expect(screen.queryByTestId("training-recovery-title")).toBeNull();
  });

  it("draws the Training cards as skeletons until the Exercise Catalog loads", async () => {
    const memory = trainingInMemory();

    renderTraining({
      ...memory,
      training: { ...memory.training, listExercises: () => Effect.never },
    });

    expect(await screen.findByTestId("training-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("training-tabs")).toBeNull();
  });

  it("creates a Template from the Exercise Catalog with its target Sets", async () => {
    const memory = trainingInMemory();

    renderTraining(memory);
    await openLibrary();
    await tap("training-template-new");

    await tap("training-template-save");
    expect(screen.getByTestId("training-template-notice").textContent).toBe(
      "Podaj nazwę i wybierz co najmniej jedno ćwiczenie.",
    );

    type("training-template-name", "  Nogi ");
    await tap("training-template-add");
    await screen.findByTestId(`training-picker-${squat.id}`);
    await tap(`training-picker-${squat.id}`);
    await tap(`training-picker-${row.id}`);
    await tap(`training-picker-${row.id}`);
    expect(screen.getByTestId(`training-picker-${squat.id}`).getAttribute("aria-checked")).toBe(
      "true",
    );
    await tap("training-picker-add");
    await tap("training-template-exercise-1-open");
    await tap("training-template-exercise-1-sets-more");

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

    await openLibrary();
    await screen.findByText("Góra A");
    await tap(`training-template-remove-${upper.id}`);
    expect(screen.getByText("Usunąć szablon Góra A?")).toBeTruthy();
    await tap(`training-template-remove-confirm-${upper.id}`);

    expect(await screen.findByTestId("training-templates-empty")).toBeTruthy();
  });

  it("logs a Strength Session from a Template with SetTileRow and refreshes the Weekly Volume", async () => {
    const memory = trainingInMemory({ templates: [upper], previous: [benchBefore] });
    const { felt, haptics } = recordingHaptics();

    renderTraining(memory, { haptics });
    await openLibrary();
    await screen.findByText("Góra A");
    await tap(`training-template-start-${upper.id}`);

    expect(screen.getByTestId("training-session-title").textContent).toBe("Góra A");
    expect(await screen.findByText("Poprzednio 2 gru: 80 × 8, 82,5 × 6")).toBeTruthy();

    type("training-set-1-1-load", "85");
    type("training-set-1-1-reps", "7");
    await tap("training-set-1-1-tile");
    expect(screen.getByTestId("training-set-1-1-tile").getAttribute("aria-checked")).toBe("true");

    await tap("training-set-1-2-more");
    await tap("training-set-1-2-rir-1");
    await tap("training-set-1-2-tile");
    expect(screen.getByTestId("training-set-1-2-load")).toHaveProperty("value", "82,5");

    await tap("training-exercise-1-add-set");
    await tap("training-set-1-3-more");
    await tap("training-set-1-3-warm-up");
    type("training-set-1-3-load", "40");
    await tap("training-set-1-3-tile");

    await tap("training-session-finish");

    expect(memory.logged).toHaveLength(1);
    expect(memory.logged[0]).toMatchObject({
      templateId: upper.id,
      exercises: [
        {
          exerciseId: bench.id,
          sets: [
            { kind: "working", load: 85, reps: 7 },
            { kind: "working", load: 82.5, reps: 6, rir: 1 },
            { kind: "warmUp", load: 40, reps: 6 },
          ],
        },
      ],
    });
    expect(felt.at(-1)).toBe("success");
    expect(await screen.findByTestId("training-saved")).toBeTruthy();
    expect(screen.queryByTestId("training-resume")).toBeNull();
    await tap("training-tabs-calendar");
    expect((await screen.findByTestId("training-volume-chest-sets")).textContent).toBe("2");
    expect(
      within(screen.getByTestId("training-recent")).getByText("Ćwiczenia: 1 · Serie robocze: 2"),
    ).toBeTruthy();
  });

  it("says a Strength Session waits on the phone when the api cannot be reached", async () => {
    const memory = trainingInMemory({ templates: [upper], previous: [benchBefore] });

    const unreachable = clientsWith({}, noDiagnostics, {
      ...memory.training,
      logStrengthSession: () =>
        Effect.fail(new TrainingUnavailableError({ reason: "connection refused" })),
    });

    renderWithHaptics(
      <Training />,
      layerWithTrainingStorage(
        unreachable,
        Layer.mergeAll(
          layerMemory,
          Layer.succeed(Connectivity, Connectivity.of({ online: Stream.make(true) })),
        ),
      ),
    );

    await openLibrary();
    await screen.findByText("Góra A");
    await tap(`training-template-start-${upper.id}`);
    await screen.findByText("Poprzednio 2 gru: 80 × 8, 82,5 × 6");
    await tap("training-set-1-1-tile");
    await tap("training-session-finish");

    expect((await screen.findByTestId("training-saved")).textContent).toBe(
      "Trening zapisany na telefonie. Wyślę go, gdy wróci zasięg.",
    );
    expect(memory.logged).toStrictEqual([]);
  });

  it("says a waiting Strength Session is saved once it is uploaded", async () => {
    const memory = trainingInMemory({ templates: [upper], previous: [benchBefore] });
    const online = Effect.runSync(SubscriptionRef.make(false));

    const Uploading = () => {
      useAtomMount(sessionUploadSync);

      return <Training />;
    };

    renderWithHaptics(
      <Uploading />,
      layerWithTrainingStorage(
        clientsWith({}, noDiagnostics, memory.training),
        Layer.mergeAll(
          layerMemory,
          Layer.succeed(Connectivity, Connectivity.of({ online: SubscriptionRef.changes(online) })),
        ),
      ),
    );

    await openLibrary();
    await screen.findByText("Góra A");
    await tap(`training-template-start-${upper.id}`);
    await screen.findByText("Poprzednio 2 gru: 80 × 8, 82,5 × 6");
    await tap("training-set-1-1-tile");
    await tap("training-session-finish");

    expect((await screen.findByTestId("training-saved")).textContent).toBe(
      "Trening zapisany na telefonie. Wyślę go, gdy wróci zasięg.",
    );

    await act(() => Effect.runPromise(SubscriptionRef.set(online, true)));

    await waitFor(() =>
      expect(screen.getByTestId("training-saved").textContent).toBe(
        "Trening zapisany. Serie robocze w tygodniu są przeliczone.",
      ),
    );
    expect(memory.logged).toHaveLength(1);
  });

  it("refuses a Set without a Load and a Session without a confirmed Set", async () => {
    const memory = trainingInMemory();
    const { felt, haptics } = recordingHaptics();

    renderTraining(memory, { haptics });
    await screen.findByTestId("training-day-empty");
    await tap("training-ad-hoc-start");
    await tap("training-session-add-exercise");
    await screen.findByTestId(`training-picker-${squat.id}`);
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
    await tap("training-session-discard-cancel");
    await tap("training-session-discard");
    await tap("training-session-discard-confirm");
    await waitFor(() => expect(screen.queryByTestId("training-session")).toBeNull());
    expect(screen.getByTestId("training-calendar")).toBeTruthy();
    expect(screen.queryByTestId("training-resume")).toBeNull();
  });

  it("takes a quarter of the sets off today's Planned Workout with one tap", async () => {
    const now = dayOf(localNow());

    const planned = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
      day: now,
      title: "Góra A",
      exercises: [{ ...benchTarget, suggestedLoadKg: 80 }],
    });

    const memory = trainingInMemory({ plannedWorkouts: [planned] });
    const { felt, haptics } = recordingHaptics();

    renderTraining(memory, {
      haptics,
      getDailyCockpit: () => Effect.succeed(cockpit({ severity: "alert", headline: "Zmęczenie" })),
    });

    expect((await screen.findByTestId("training-recovery-adjust")).textContent).toBe(
      "Dostosuj dzisiejszy trening (-25% serii)",
    );
    await tap("training-recovery-adjust");

    expect(memory.adjusted).toStrictEqual([planned.id]);
    expect(felt.at(-1)).toBe("success");
    expect((await screen.findByTestId("training-recovery-outcome")).textContent).toBe(
      "Dzisiejszy trening ma teraz mniej serii.",
    );
    await waitFor(() => expect(screen.queryByTestId("training-recovery-adjust")).toBeNull());
    expect(await screen.findByText("Wariant lżejszy")).toBeTruthy();
  });

  it("offers no lighter variant when recovery is normal", async () => {
    renderTraining(
      trainingInMemory({
        plannedWorkouts: [
          plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
            day: dayOf(localNow()),
            title: "Góra A",
            exercises: [{ ...benchTarget, suggestedLoadKg: 80 }],
          }),
        ],
      }),
    );

    expect(await screen.findByTestId("training-recovery-ok")).toBeTruthy();
    expect(textOf("training-recovery-title")).toBe("Organizm w normie");
    expect(textOf("training-recovery-ok")).toContain("Sygnały są blisko Twojej normy.");
    expect(await screen.findByText("Góra A")).toBeTruthy();
    expect(screen.queryByTestId("training-recovery-adjust")).toBeNull();
  });

  it("opens a Workout Draft from the compact inbox", async () => {
    const draft = strengthSessionOf("00000000-0000-4000-a000-000000000031", {
      day: Day.make("2026-12-05"),
      exercises: [],
      status: "draft",
      draftReview: {
        detectedExercises: [
          {
            position: 0,
            garminCategory: null,
            garminExerciseName: null,
            exerciseId: bench.id,
            sets: [{ kind: "working", load: 0, reps: 8, rir: null }],
          },
        ],
        issues: [
          DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: 1 }),
          DraftIssue.cases.SkippedPlannedExercise.make({ exerciseId: squat.id }),
        ],
      },
    });

    renderTraining(trainingInMemory({ drafts: [draft] }));

    expect((await screen.findByTestId("training-drafts-inbox-title")).textContent).toBe(
      "1 szkic z zegarka do sprawdzenia",
    );
    expect(textOf("training-drafts-inbox-subtitle")).toBe("sob., 5 gru · 2 rzeczy do sprawdzenia");
    expect(textOf("training-sync-draft-count")).toBe("1");
    await tap("training-drafts-inbox");

    expect((await screen.findByTestId("training-draft-review-issues")).textContent).toBe(
      "2 rzeczy do sprawdzenia",
    );
  });

  it("collapses multiple Workout Drafts into one inbox sorted newest first and badges the watch button", async () => {
    const draftOn = (id: string, day: string, issueCount = 0) =>
      strengthSessionOf(id, {
        day: Day.make(day),
        exercises: [],
        status: "draft",
        draftReview: {
          detectedExercises: [
            {
              position: 0,
              garminCategory: null,
              garminExerciseName: null,
              exerciseId: bench.id,
              sets: [{ kind: "working", load: 80, reps: 8, rir: null }],
            },
          ],
          issues: Array.from({ length: issueCount }, (_, index) =>
            DraftIssue.cases.MissingLoad.make({ position: 0, setNumber: index + 1 }),
          ),
        },
      });

    const drafts = [
      draftOn("00000000-0000-4000-a000-000000000041", "2026-12-01"),
      draftOn("00000000-0000-4000-a000-000000000042", "2026-12-06", 1),
      draftOn("00000000-0000-4000-a000-000000000043", "2026-12-03"),
      draftOn("00000000-0000-4000-a000-000000000044", "2026-12-05"),
    ];

    renderTraining(trainingInMemory({ drafts }));

    expect((await screen.findByTestId("training-drafts-inbox-title")).textContent).toBe(
      "4 szkice z zegarka do sprawdzenia",
    );
    expect(textOf("training-drafts-inbox-subtitle")).toBe(
      "6 gru, 5 gru, 3 gru +1 · uzupełnią objętość",
    );
    expect(textOf("training-sync-draft-count")).toBe("4");
    expect(screen.getAllByTestId("training-drafts-inbox")).toHaveLength(1);

    await openLibrary();
    expect(screen.queryByTestId("training-drafts-inbox")).toBeNull();
    await tap("training-tabs-calendar");
    await tap("training-drafts-inbox");

    expect((await screen.findByTestId("training-draft-review-issues")).textContent).toBe(
      "1 rzecz do sprawdzenia",
    );
    expect(screen.getByTestId("training-draft-queue")).toBeTruthy();
  });

  it("starts a workout without a plan when nothing can be loaded", async () => {
    const offline = Effect.fail(new TrainingUnavailableError({ reason: "offline" }));
    const { training } = trainingInMemory();

    renderTraining({ training: { ...training, listPlannedWorkouts: () => offline } });
    await screen.findByTestId("training-unavailable");
    await tap("training-ad-hoc-start");
    expect(textOf("training-session-title")).toBe("Trening bez planu");
    cleanup();

    renderTraining({ training: { ...training, listExercises: () => offline } });
    await screen.findByTestId("training-unavailable");
    expect(screen.queryByTestId("training-tabs")).toBeNull();
    await tap("training-ad-hoc-start");
    expect(textOf("training-session-title")).toBe("Trening bez planu");
  });

  it("starts today's Planned Workout from the copy on the phone and says it is one", async () => {
    const offline = Effect.fail(new TrainingUnavailableError({ reason: "offline" }));
    const { training } = trainingInMemory();

    const workout = plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
      day: dayOf(localNow()),
      title: "Góra A",
      exercises: [{ ...benchTarget, suggestedLoadKg: 82.5 }],
    });

    const saved = Layer.effectDiscard(
      Effect.gen(function* () {
        const store = yield* TrainingLocalStore;

        yield* store.replaceExercises([bench]);
        yield* store.replaceTemplates([upper]);
        yield* store.replacePlannedWorkouts(workout.day, workout.day, [workout]);
      }),
    );

    renderWithHaptics(
      <Training />,
      layerWithTrainingStorage(
        clientsWith({}, noDiagnostics, {
          ...training,
          listExercises: () => offline,
          listTemplates: offline,
          listPlannedWorkouts: () => offline,
        }),
        Layer.mergeAll(
          saved.pipe(Layer.provideMerge(layerMemory)),
          Layer.succeed(Connectivity, Connectivity.of({ online: Stream.make(false) })),
        ),
      ),
    );

    expect((await screen.findByTestId("training-saved-plan")).textContent).toBe(
      "Brak połączenia. Pokazuję plan zapisany na telefonie.",
    );
    await openLibrary();
    expect(await screen.findByTestId(`training-template-start-${upper.id}`)).toBeTruthy();
    await tap("training-tabs-calendar");
    await tap(`training-planned-${workout.id}-start`);
    expect(textOf("training-session-title")).toBe("Góra A");
    expect(screen.getByTestId("training-set-1-1-load")).toHaveProperty("value", "82,5");
  });

  it("counts the Strength Sessions waiting on the phone apart from a refused one, which can be removed", async () => {
    const alerts = recordingAlerts();

    const waiting = Layer.effectDiscard(
      Effect.gen(function* () {
        const store = yield* TrainingLocalStore;

        for (const startedAt of ["2026-12-04T17:00:00.000Z", "2026-12-05T17:00:00.000Z"]) {
          yield* store.enqueueSessionWrite({
            day: Day.make(startedAt.slice(0, 10)),
            startedAt: DateTime.makeUnsafe(startedAt),
            exercises: [{ exerciseId: bench.id, sets: [{ load: 80, reps: 8 }] }],
          });
        }

        const [first] = yield* store.listPendingSessionWrites;

        if (first !== undefined) {
          yield* store.recordPendingSessionWriteError(first.seq, "ExerciseNotFoundError");
        }
      }),
    );

    renderWithHaptics(
      <Training />,
      layerWithTrainingStorage(
        clientsWith({}, noDiagnostics, trainingInMemory().training),
        Layer.mergeAll(
          waiting.pipe(Layer.provideMerge(layerMemory)),
          Layer.succeed(Connectivity, Connectivity.of({ online: Stream.make(false) })),
        ),
      ),
    );

    expect((await screen.findByTestId("training-pending")).textContent).toBe(
      "1 trening czeka na wysłanie",
    );
    expect(textOf("training-pending-reason")).toBe(
      "Zapis jest na telefonie. Wyślę go, gdy wróci zasięg.",
    );
    expect(textOf("training-pending-rejected-1")).toBe("Nie udało się zapisać treningu");
    expect(textOf("training-pending-rejected-1-reason")).toBe(
      "Trening z 4 gru: nie ma już takiego ćwiczenia.",
    );

    await tap("training-pending-rejected-1-remove");
    expect(alerts.titles()).toStrictEqual(["Usunąć trening z telefonu?"]);
    await alerts.press("Anuluj");
    expect(screen.getByTestId("training-pending-rejected-1")).toBeTruthy();

    await tap("training-pending-rejected-1-remove");
    await alerts.press("Usuń z telefonu");
    await waitFor(() => expect(screen.queryByTestId("training-pending-rejected-1")).toBeNull());
    expect(textOf("training-pending")).toBe("1 trening czeka na wysłanie");
  });
});
