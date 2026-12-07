import { DiagnosticsUnavailableError } from "@body-os/client-runtime/diagnostics";
import type { AdherenceInput, DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import { BUILT_IN_TAGS, CheckIn } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { DAY_STRIP_DAYS } from "@body-os/domain/diagnostics/daily-cockpit";
import { DiagnosticRuleId, Finding } from "@body-os/domain/diagnostics/diagnostics";
import type { EvidenceItem } from "@body-os/domain/diagnostics/diagnostics";
import { Day } from "@body-os/domain/telemetry/day";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Latch } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import type { HazeVariant } from "../../../shared/ui/haze-background.tsx";
import { HazeShiftProvider } from "../../../shared/ui/haze-shift.tsx";
import { clientsWith, noCheckIns, noDiagnostics, nothingLogged } from "../../../test/clients.ts";
import {
  adherenceOf,
  cockpitFor,
  experimentDayOf,
  experimentOf,
  shiftDay,
} from "../../../test/diagnostics.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { TodayScreen } from "./today-screen.tsx";

const localDay = (daysAgo: number) =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }).pipe(
    DateTime.subtract({ days: daysAgo }),
  );

const dayKey = (daysAgo: number) => Day.make(DateTime.formatIsoDate(localDay(daysAgo)));

const longLabel = (day: DateTime.Zoned) =>
  DateTime.format(day, { locale: "pl-PL", weekday: "long", day: "numeric", month: "long" });

const tap = (testID: string) => fireEvent.click(screen.getByTestId(testID));

const textOf = (testID: string) => screen.getByTestId(testID).textContent;

const evidence = (fields: Partial<EvidenceItem> & Pick<EvidenceItem, "signal">): EvidenceItem => ({
  label: "Tętno spoczynkowe",
  value: 56,
  baselineMean: 51,
  baselineStandardDeviation: 2.5,
  ewma: 52,
  deviation: 2,
  delta: 5,
  sampleCount: 45,
  minimumSample: 7,
  windowDays: 60,
  unit: "bpm",
  ...fields,
});

const watchedDay = (day: Day) =>
  cockpitFor(day, {
    overallSeverity: "watch",
    headline: "Wczesny sygnał infekcji lub stanu zapalnego",
    verdict: "Tętno i temperatura skóry są powyżej Twojej normy.",
    facts: [
      {
        signal: "sleep_duration",
        label: "Sen",
        value: 432.4,
        unit: "min",
        baselineMean: 450,
        delta: -17.6,
        deviation: -0.4,
        direction: "typical",
        summary: "W Twojej normie",
      },
      {
        signal: "night_stress",
        label: "Stres nocny",
        value: 24,
        unit: "pts",
        baselineMean: 20,
        delta: 4,
        deviation: 0.8,
        direction: "typical",
        summary: "W Twojej normie",
      },
      {
        signal: "resting_heart_rate",
        label: "Tętno spoczynkowe",
        value: 56,
        unit: "bpm",
        baselineMean: 51,
        delta: 5,
        deviation: 2,
        direction: "higher",
        summary: "Powyżej normy (+5 bpm)",
      },
    ],
    findings: [
      new Finding({
        ruleId: DiagnosticRuleId.make("health_early_infection"),
        pillar: "health",
        severity: "watch",
        title: "Wczesny sygnał infekcji lub stanu zapalnego",
        verdict: "Tętno spoczynkowe i temperatura skóry rosną razem.",
        recommendation: "Zrób dziś lżejszy dzień.",
        relatedTags: [],
        evidence: [],
      }),
      new Finding({
        ruleId: DiagnosticRuleId.make("well_being_sleep_debt"),
        pillar: "well_being",
        severity: "watch",
        title: "Dług senny",
        verdict: "Przez ostatnie 7 nocy spałeś krócej niż zwykle.",
        recommendation: "Połóż się dziś 30 minut wcześniej.",
        relatedTags: [],
        evidence: [],
      }),
    ],
    evidence: [
      evidence({ signal: "resting_heart_rate" }),
      evidence({
        signal: "hrv",
        label: "HRV nocne",
        value: null,
        baselineMean: null,
        baselineStandardDeviation: null,
        deviation: null,
        delta: null,
        sampleCount: 3,
        unit: "ms",
      }),
    ],
    dayStrip: Array.from({ length: DAY_STRIP_DAYS }, (_, index) => ({
      day: shiftDay(day, index - DAY_STRIP_DAYS + 1),
      completeness: index === DAY_STRIP_DAYS - 1 ? 0.86 : 0.57,
      hasTelemetry: true,
      hasCheckIn: false,
      severity: "ok" as const,
    })),
  });

const recordingHaptics = () => {
  const felt: Array<keyof HapticFeedback> = [];

  return {
    felt,
    haptics: {
      selection: () => felt.push("selection"),
      success: () => felt.push("success"),
      failure: () => felt.push("failure"),
    },
  };
};

const renderToday = (
  diagnostics: Partial<DiagnosticsClientApi>,
  options: {
    readonly haptics?: HapticFeedback;
    readonly onHaze?: (toward: HazeVariant | undefined) => void;
  } = {},
) =>
  renderSignedIn(
    <HazeShiftProvider value={options.onHaze ?? (() => undefined)}>
      <HapticsProvider value={options.haptics ?? recordingHaptics().haptics}>
        <TodayScreen />
      </HapticsProvider>
    </HazeShiftProvider>,
    clientsWith(noCheckIns, diagnostics),
  );

describe("TodayScreen", () => {
  it("opens on today and shows the last seven days", async () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

    const today = localDay(0);

    expect(screen.getAllByRole("button", { name: /kompletność danych 0%$/ })).toHaveLength(7);
    expect(
      screen
        .getByTestId(`today-day-${DateTime.formatIsoDate(today)}`)
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(await screen.findByTestId("today-hero-headline")).toBeTruthy();
    expect(textOf("today-hero-date")).toBe(longLabel(today));
  });

  it("shows dashes, not made-up numbers, before the watch has sent data", async () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

    expect((await screen.findByTestId("today-hero-headline")).textContent).toBe(
      "Brak danych z zegarka",
    );
    expect(textOf("today-hero-status")).toBe("Brak danych");
    expect(screen.getByTestId("today-status-missing")).toBeTruthy();
    expect(textOf("today-fact-sleep_duration-value")).toBe("brak");
    expect(textOf("today-fact-night_stress-value")).toBe("brak");
    expect(textOf("today-fact-resting_heart_rate-value")).toBe("brak");
  });

  it("fills each ring of the strip with that Day's real completeness", async () => {
    renderToday({ ...noDiagnostics, getDailyCockpit: (day) => Effect.succeed(watchedDay(day)) });

    expect(
      await screen.findByRole("button", {
        name: `${longLabel(localDay(0))}, kompletność danych 86%`,
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /kompletność danych 57%$/ })).toHaveLength(6);
  });

  it("reads the cockpit of the Day a person picks in the strip", async () => {
    const asked: Array<Day> = [];

    renderToday({
      ...noDiagnostics,
      getDailyCockpit: (day) =>
        Effect.sync(() => {
          asked.push(day);

          return cockpitFor(day, {
            headline: day === dayKey(6) ? "Organizm w normie" : "Brak danych z zegarka",
          });
        }),
    });

    await screen.findByTestId("today-hero-headline");
    tap(`today-day-${dayKey(6)}`);

    expect(await screen.findByText("Organizm w normie")).toBeTruthy();
    expect(textOf("today-hero-date")).toBe(longLabel(localDay(6)));
    expect(asked).toContain(dayKey(6));
  });

  it("holds the hero's place with a skeleton until the first Day arrives", async () => {
    const arrived = Latch.makeUnsafe(false);

    renderToday({
      ...noDiagnostics,
      getDailyCockpit: (day) => arrived.whenOpen(Effect.succeed(watchedDay(day))),
    });

    expect(screen.getByTestId("today-skeleton")).toBeTruthy();
    expect(screen.getByTestId("today-experiments-skeleton")).toBeTruthy();
    expect(textOf("today-hero-date")).toBe(longLabel(localDay(0)));
    expect(screen.queryByTestId("today-hero")).toBeNull();

    await act(async () => arrived.openUnsafe());

    expect(await screen.findByTestId("today-status-watch")).toBeTruthy();
    expect(screen.queryByTestId("today-skeleton")).toBeNull();
    expect(screen.queryByTestId("today-experiments-skeleton")).toBeNull();
  });

  it("keeps the previous Day on screen, dimmed, while the picked Day loads", async () => {
    const arrived = Latch.makeUnsafe(false);

    renderToday({
      ...noDiagnostics,
      getDailyCockpit: (day) =>
        day === dayKey(0)
          ? Effect.succeed(watchedDay(day))
          : arrived.whenOpen(Effect.succeed(cockpitFor(day, { headline: "Organizm w normie" }))),
    });

    await screen.findByTestId("today-status-watch");
    tap(`today-day-${dayKey(3)}`);

    expect(screen.queryByTestId("today-skeleton")).toBeNull();
    expect(textOf("today-hero-headline")).toBe("Wczesny sygnał infekcji lub stanu zapalnego");
    expect(textOf("today-hero-date")).toBe(longLabel(localDay(0)));
    expect(screen.getByTestId("today-hero-frame").getAttribute("aria-busy")).toBe("true");

    await act(async () => arrived.openUnsafe());

    await waitFor(() => expect(textOf("today-hero-headline")).toBe("Organizm w normie"));
    expect(textOf("today-hero-date")).toBe(longLabel(localDay(3)));
    expect(screen.getByTestId("today-hero-frame").getAttribute("aria-busy")).not.toBe("true");
  });

  it("asks for the check-in of the Day picked in the strip", async () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

    tap(`today-day-${dayKey(2)}`);
    fireEvent.click(await screen.findByRole("button", { name: "Zacznij" }));

    expect(textOf("check-in-day")).toBe(longLabel(localDay(2)));
  });

  it("states how the body stands, the Finding and the three facts with tabular numbers", async () => {
    renderToday({ ...noDiagnostics, getDailyCockpit: (day) => Effect.succeed(watchedDay(day)) });

    expect(await screen.findByTestId("today-status-watch")).toBeTruthy();
    expect(textOf("today-hero-status")).toBe("Uwaga");
    expect(textOf("today-hero-verdict")).toBe("Tętno i temperatura skóry są powyżej Twojej normy.");
    expect(textOf("today-hero-recommendation")).toBe("Sugestia: Zrób dziś lżejszy dzień.");
    expect(screen.queryByTestId("today-finding-health_early_infection")).toBeNull();
    expect(textOf("today-finding-well_being_sleep_debt")).toContain(
      "Sugestia: Połóż się dziś 30 minut wcześniej.",
    );
    expect(textOf("today-fact-sleep_duration-value")).toBe("7 h 12 min");
    expect(textOf("today-fact-night_stress-value")).toBe("24 pkt");
    expect(textOf("today-fact-resting_heart_rate-value")).toBe("56 bpm");
  });

  it("shows each Signal against its 60-day Baseline behind Pokaż liczby", async () => {
    renderToday({ ...noDiagnostics, getDailyCockpit: (day) => Effect.succeed(watchedDay(day)) });

    await screen.findByTestId("today-status-watch");

    expect(screen.queryByTestId("today-evidence")).toBeNull();

    tap("today-evidence-toggle");

    expect(textOf("today-evidence-resting_heart_rate-value")).toBe("56 bpm");
    expect(textOf("today-evidence-resting_heart_rate-baseline")).toBe("51\u00A0bpm ± 3\u00A0bpm");
    expect(textOf("today-evidence-resting_heart_rate-deviation")).toBe("+2,0 σ");
    expect(textOf("today-evidence-resting_heart_rate-sample")).toBe("n = 45 z 60 dni");
    expect(textOf("today-evidence-hrv-value")).toBe("brak");
    expect(textOf("today-evidence-hrv-sample")).toBe("Za mało danych: 3 z 7 potrzebnych dni");

    tap("today-evidence-toggle");

    expect(screen.queryByTestId("today-evidence")).toBeNull();
  });

  it("shifts the sky toward mist when recovery dropped, and back when it did not", async () => {
    const shifts: Array<HazeVariant | undefined> = [];

    renderToday(
      {
        ...noDiagnostics,
        getDailyCockpit: (day) =>
          Effect.succeed(day === dayKey(0) ? watchedDay(day) : cockpitFor(day)),
      },
      { onHaze: (toward) => shifts.push(toward) },
    );

    await screen.findByTestId("today-status-watch");
    await waitFor(() => expect(shifts.at(-1)).toBe("mist"));

    tap(`today-day-${dayKey(1)}`);

    await waitFor(() => expect(shifts.at(-1)).toBeUndefined());
  });

  it("reads the cockpit again after the Check-in is saved", async () => {
    let asked = 0;
    let stored: CheckIn | undefined;

    renderSignedIn(
      <TodayScreen />,
      clientsWith(
        {
          get: (day) =>
            stored === undefined
              ? Effect.fail(new CheckInNotFoundError({ day }))
              : Effect.succeed(stored),
          listTags: Effect.succeed(BUILT_IN_TAGS),
          log: (day, input) =>
            Effect.sync(() => {
              stored = new CheckIn({
                day,
                tags: input.tags ?? [],
                energy: null,
                soreness: null,
                note: null,
                createdAt: DateTime.nowUnsafe(),
                updatedAt: DateTime.nowUnsafe(),
              });

              return stored;
            }),
        },
        {
          ...noDiagnostics,
          getDailyCockpit: (day) =>
            Effect.sync(() => {
              asked += 1;

              return cockpitFor(day);
            }),
        },
      ),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Zacznij" }));

    const before = asked;

    tap("check-in-tag-sauna");
    await act(async () => tap("check-in-save"));

    await waitFor(() => expect(asked).toBeGreaterThan(before));
  });

  it("asks about the Experiment covering the Day and logs Adherence in one tap", async () => {
    const experiment = experimentOf();
    const logged: Array<AdherenceInput> = [];
    const { felt, haptics } = recordingHaptics();

    renderToday(
      {
        ...noDiagnostics,
        getDailyCockpit: (day) =>
          Effect.succeed(
            cockpitFor(day, {
              experiments: [
                experimentDayOf(experiment, {
                  adherence:
                    logged.length === 0
                      ? null
                      : adherenceOf(experiment, day, logged.at(-1)?.adhered ?? false),
                }),
              ],
            }),
          ),
        logExperimentAdherence: (input) =>
          Effect.sync(() => {
            logged.push(input);

            return adherenceOf(experiment, input.day, input.adhered);
          }),
      },
      { haptics },
    );

    const testID = `today-experiment-${experiment.id}`;

    expect((await screen.findByTestId(`${testID}-body`)).textContent).toBe(
      "Dzień 6 z 14. Udało się dziś trzymać planu?",
    );

    await act(async () => tap(`${testID}-action`));

    expect(logged).toStrictEqual([{ experimentId: experiment.id, day: dayKey(0), adhered: true }]);
    expect(felt).toStrictEqual(["selection", "success"]);
    await waitFor(() =>
      expect(textOf(`${testID}-body`)).toBe("Dzień 6 z 14. Zapisano: trzymanie się planu."),
    );

    await act(async () => tap(`${testID}-secondary`));

    expect(logged.at(-1)?.adhered).toBe(false);
    await waitFor(() =>
      expect(textOf(`${testID}-body`)).toBe("Dzień 6 z 14. Zapisano: tym razem bez zmiany."),
    );
  });

  it("says why the Day cannot be read and reads it again on retry", async () => {
    let failing = true;

    renderToday({
      ...noDiagnostics,
      getDailyCockpit: (day) =>
        failing
          ? Effect.fail(new DiagnosticsUnavailableError({ reason: "brak sieci" }))
          : Effect.succeed(cockpitFor(day)),
    });

    expect(await screen.findByText("Powód: brak sieci")).toBeTruthy();

    failing = false;
    tap("today-retry");

    expect(await screen.findByTestId("today-hero-headline")).toBeTruthy();
  });
});
