import { DiagnosticsUnavailableError } from "@body-os/client-runtime/diagnostics";
import type {
  AdherenceInput,
  DiagnosticsClientApi,
  ExperimentEndingInput,
} from "@body-os/client-runtime/diagnostics";
import type { Experiment, NewExperiment } from "@body-os/domain/diagnostics/experiment";
import { Day } from "@body-os/domain/telemetry/day";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import {
  adherenceOf,
  cockpitFor,
  correlationOf,
  correlationReportOf,
  experimentDayOf,
  experimentOf,
  reportOf,
} from "../../../test/diagnostics.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { AnalysisScreen } from "./analysis-screen.tsx";

const today = Day.make(
  DateTime.formatIsoDate(
    DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }),
  ),
);

const tap = (testID: string) => fireEvent.click(screen.getByTestId(testID));

const textOf = (testID: string) => screen.getByTestId(testID).textContent;

const silentHaptics: HapticFeedback = {
  selection: () => undefined,
  success: () => undefined,
  failure: () => undefined,
};

const renderAnalysis = (diagnostics: Partial<DiagnosticsClientApi>) =>
  renderSignedIn(
    <HapticsProvider value={silentHaptics}>
      <AnalysisScreen />
    </HapticsProvider>,
    clientsWith(noCheckIns, diagnostics),
  );

const sauna = correlationOf("sauna", {
  status: "ready",
  nWith: 9,
  nWithout: 31,
  meanWith: 21.2,
  meanWithout: 24.4,
  delta: -3.2,
  percentDelta: -13.1,
  summary: "Po dniach z sauną stres nocny niższy o 3,2 pkt.",
});

describe("AnalysisScreen", () => {
  it("starts on tag correlations and switches to the experiment", async () => {
    renderAnalysis(noDiagnostics);

    expect(await screen.findByTestId("analysis-tag-correlations")).toBeTruthy();
    expect(screen.queryByTestId("analysis-experiment")).toBeNull();

    tap("analysis-view-experiment");

    expect(screen.getByTestId("analysis-experiment")).toBeTruthy();
    expect(screen.queryByTestId("analysis-tag-correlations")).toBeNull();
  });

  it("holds the place of the patterns and the Experiments with skeletons while they load", () => {
    renderAnalysis({
      ...noDiagnostics,
      getTagCorrelations: Effect.never,
      listExperiments: Effect.never,
    });

    expect(screen.getByRole("progressbar", { name: "Wczytuję…" }).dataset["testid"]).toBe(
      "patterns-loading",
    );

    tap("analysis-view-experiment");

    expect(screen.getByTestId("experiment-loading")).toBeTruthy();
    expect(screen.queryByText("Wczytuję…")).toBeNull();
  });

  it("says there are no patterns yet when no Tag was logged", async () => {
    renderAnalysis(noDiagnostics);

    expect(await screen.findByTestId("patterns-empty")).toBeTruthy();
  });

  it("shows a confirmed pattern with its effect, and keeps short samples apart", async () => {
    renderAnalysis({
      ...noDiagnostics,
      getTagCorrelations: Effect.succeed(
        correlationReportOf([
          sauna,
          correlationOf("alkohol", { nWith: 4, nWithout: 30 }),
          correlationOf("alkohol", { signal: "hrv", nWith: 5, nWithout: 29 }),
        ]),
      ),
    });

    const row = await screen.findByTestId("patterns-row-sauna-night_stress");

    expect(row.textContent).toContain("−13%");
    expect(row.textContent).toContain("Stres nocny");
    expect(row.textContent).toContain("9 nocy z tagiem · 31 bez");
    expect(row.textContent).toContain("Po dniach z sauną stres nocny niższy o 3,2 pkt.");
    expect(screen.queryByTestId("patterns-row-alkohol-night_stress")).toBeNull();
    expect(textOf("patterns-collecting-alkohol")).toContain("5 z 7 nocy z tagiem · 30 z 7 bez");
  });

  it("says why the patterns cannot be read and retries", async () => {
    let failing = true;

    renderAnalysis({
      ...noDiagnostics,
      getTagCorrelations: Effect.suspend(() =>
        failing
          ? Effect.fail(new DiagnosticsUnavailableError({ reason: "brak sieci" }))
          : Effect.succeed(correlationReportOf([sauna])),
      ),
    });

    expect(await screen.findByText("Nie udało się wczytać: brak sieci")).toBeTruthy();

    failing = false;
    tap("patterns-unavailable-retry");

    expect(await screen.findByTestId("patterns-row-sauna-night_stress")).toBeTruthy();
  });

  it("starts an Experiment from the sheet and shows it as active", async () => {
    const stored: Array<Experiment> = [];
    const started: Array<NewExperiment> = [];

    renderAnalysis({
      ...noDiagnostics,
      listExperiments: Effect.sync(() => [...stored]),
      getExperimentReport: (id) =>
        Effect.succeed(
          reportOf(stored.find((experiment) => experiment.id === id) ?? experimentOf()),
        ),
      startExperiment: (input) =>
        Effect.sync(() => {
          started.push(input);

          const experiment = experimentOf({
            intervention: input.intervention,
            startDay: input.startDay,
            endDay: input.endDay,
          });

          stored.push(experiment);

          return experiment;
        }),
    });

    tap("analysis-view-experiment");
    fireEvent.click(await screen.findByTestId("experiment-new"));

    await act(async () => tap("experiment-form-start"));

    expect(textOf("experiment-form-failure")).toBe("Opisz zmianę w 1–120 znakach.");

    fireEvent.change(screen.getByTestId("experiment-form-intervention"), {
      target: { value: "kofeina tylko do 14:00" },
    });
    fireEvent.change(screen.getByTestId("experiment-form-hypothesis"), {
      target: { value: "Niższy stres nocny" },
    });
    tap("experiment-form-days-7");
    tap("experiment-form-signal-night_stress");
    tap("experiment-form-signal-hrv");

    await act(async () => tap("experiment-form-start"));

    expect(started).toHaveLength(1);
    expect(started[0]?.intervention).toBe("kofeina tylko do 14:00");
    expect(started[0]?.startDay).toBe(today);
    expect(started[0]?.targetSignals).toStrictEqual(["night_stress", "hrv"]);
    await waitFor(() => expect(screen.queryByTestId("experiment-form")).toBeNull());
    expect(await screen.findByText("kofeina tylko do 14:00")).toBeTruthy();
  });

  it("shows the active Experiment's progress, logs today's Adherence and opens its report", async () => {
    const experiment = experimentOf();
    const logged: Array<AdherenceInput> = [];

    renderAnalysis({
      ...noDiagnostics,
      listExperiments: Effect.succeed([experiment]),
      getExperimentReport: () => Effect.succeed(reportOf(experiment)),
      getDailyCockpit: (day) =>
        Effect.sync(() =>
          cockpitFor(day, {
            experiments: [
              experimentDayOf(experiment, {
                adherence: logged.length === 0 ? null : adherenceOf(experiment, day, true),
              }),
            ],
          }),
        ),
      logExperimentAdherence: (input) =>
        Effect.sync(() => {
          logged.push(input);

          return adherenceOf(experiment, input.day, input.adhered);
        }),
    });

    tap("analysis-view-experiment");

    const testID = `experiment-${experiment.id}`;

    await waitFor(() => expect(textOf(`${testID}-progress`)).toBe("Dzień 6 z 14"));
    expect(textOf(`${testID}-adherence`)).toBe("Trzymanie się planu: 75% · 3 z 4 zapisanych dni");

    await act(async () => fireEvent.click(await screen.findByTestId(`${testID}-today-action`)));

    expect(logged).toStrictEqual([{ experimentId: experiment.id, day: today, adhered: true }]);

    tap(`${testID}-report-toggle`);

    expect(textOf(`${testID}-report-sample`)).toBe("Za mało danych");
    expect(textOf(`${testID}-report-night_stress`)).toContain(
      "Brakuje jeszcze 2 nocy w trakcie eksperymentu.",
    );
  });

  it("ends the active Experiment and moves it to the history", async () => {
    let experiment = experimentOf();
    const endings: Array<ExperimentEndingInput> = [];

    renderAnalysis({
      ...noDiagnostics,
      listExperiments: Effect.sync(() => [experiment]),
      getExperimentReport: () => Effect.sync(() => reportOf(experiment)),
      endExperiment: (input) =>
        Effect.sync(() => {
          endings.push(input);
          experiment = experimentOf({ status: input.status });

          return experiment;
        }),
    });

    tap("analysis-view-experiment");
    fireEvent.click(await screen.findByTestId(`experiment-${experiment.id}-end`));
    await act(async () => tap(`experiment-${experiment.id}-end-completed`));

    expect(endings).toStrictEqual([{ experimentId: experiment.id, status: "completed" }]);
    expect(await screen.findByTestId("experiment-none")).toBeTruthy();

    const row = `experiment-history-${experiment.id}`;

    expect(textOf(row)).toContain("Ukończony");

    tap(`${row}-report-toggle`);

    expect(await screen.findByText("Za mało danych, żeby ocenić eksperyment.")).toBeTruthy();
  });
});
