import { DiagnosticsUnavailableError } from "@body-os/client-runtime/diagnostics";
import type { AdherenceInput, DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import type { TelemetryClientApi } from "@body-os/client-runtime/telemetry";
import { DAY_STRIP_DAYS } from "@body-os/domain/diagnostics/daily-cockpit";
import { DiagnosticRuleId, Finding } from "@body-os/domain/diagnostics/diagnostics";
import type { EvidenceItem } from "@body-os/domain/diagnostics/diagnostics";
import { Day } from "@body-os/domain/telemetry/day";
import { MetricSeries, MetricSeriesDay, SyncSummary } from "@body-os/domain/telemetry/telemetry";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Latch } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { HapticsProvider } from "../../../shared/haptics.tsx";
import type { HapticFeedback } from "../../../shared/haptics.tsx";
import type { HazeVariant } from "../../../shared/ui/haze-background.tsx";
import { HazeShiftProvider } from "../../../shared/ui/haze-shift.tsx";
import {
  clientsWith,
  noCheckIns,
  noDiagnostics,
  noTelemetry,
  nothingLogged,
} from "../../../test/clients.ts";
import {
  adherenceOf,
  cockpitFor,
  experimentDayOf,
  experimentOf,
  shiftDay,
} from "../../../test/diagnostics.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { MetricHistoryScreen } from "./metric-history-screen.tsx";
import { TodayScreen } from "./today-screen.tsx";

const TodayStack = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: { Today: TodayScreen, MetricHistory: MetricHistoryScreen },
  }),
);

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
  value: 67,
  baselineMean: 63,
  baselineStandardDeviation: 3,
  ewma: 64,
  deviation: 1.3,
  delta: 4,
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
        value: 31,
        baselineMean: 37,
        baselineStandardDeviation: 4,
        deviation: -1.5,
        delta: -6,
        sampleCount: 43,
        unit: "ms",
      }),
      evidence({
        signal: "sleep_duration",
        label: "Czas snu",
        value: 408,
        baselineMean: 430,
        baselineStandardDeviation: 42,
        deviation: -0.5,
        delta: -22,
        sampleCount: 40,
        unit: "min",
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

const emptyDayEvidence = (day: Day) =>
  cockpitFor(day, {
    evidence: [
      evidence({
        signal: "hrv",
        label: "HRV nocne",
        value: null,
        baselineMean: 37,
        baselineStandardDeviation: 4,
        deviation: null,
        delta: null,
        sampleCount: 43,
        unit: "ms",
      }),
      evidence({
        signal: "skin_temperature_deviation",
        label: "Temperatura skóry",
        value: null,
        baselineMean: null,
        baselineStandardDeviation: null,
        deviation: null,
        delta: null,
        sampleCount: 3,
        unit: "°C",
      }),
    ],
  });

const sampleSeries = (today: Day): MetricSeries => {
  const days: Array<MetricSeriesDay> = [];

  for (let offset = 20; offset >= 0; offset -= 1) {
    const day = shiftDay(today, -offset);

    days.push(
      new MetricSeriesDay({
        day,
        core: {
          hrvAverage: offset === 0 ? 31 : 37 - (offset % 4),
          restingHeartRate: offset === 0 ? 67 : 63,
          firstHalfNightHeartRate: null,
          allDayStress: null,
          nightStress: 24,
          firstHalfNightStress: null,
          sleepDurationSeconds: 408 * 60,
          sleepOnsetAt: null,
          wakeAt: null,
          skinTemperatureDeviationCelsius: 0.1,
          respirationRate: 14.1,
          steps: null,
          trainingLoad: null,
        },
        secondary: {
          deepSleepSeconds: null,
          lightSleepSeconds: null,
          remSleepSeconds: null,
          awakeSleepSeconds: null,
          bodyBatteryHigh: null,
          bodyBatteryLow: null,
          bodyBatteryCharged: null,
          bodyBatteryDrained: null,
          sleepScore: null,
          activeKilocalories: null,
          moderateIntensityMinutes: null,
          vigorousIntensityMinutes: null,
          highStressSeconds: null,
          sleepAwakeCount: null,
        },
      }),
    );
  }

  return new MetricSeries({
    range: { from: shiftDay(today, -20), to: today },
    days,
  });
};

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
    readonly telemetry?: Partial<TelemetryClientApi>;
  } = {},
) =>
  renderSignedIn(
    <HazeShiftProvider value={options.onHaze ?? (() => undefined)}>
      <HapticsProvider value={options.haptics ?? recordingHaptics().haptics}>
        <TodayStack />
      </HapticsProvider>
    </HazeShiftProvider>,
    clientsWith(
      noCheckIns,
      diagnostics,
      undefined,
      undefined,
      undefined,
      options.telemetry ?? noTelemetry,
    ),
  );

describe("TodayScreen", () => {
  it("opens on today and shows the last seven days", async () => {
    renderSignedIn(<TodayStack />, nothingLogged);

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

  it("shows no-data status before the watch has sent data", async () => {
    renderSignedIn(<TodayStack />, nothingLogged);

    expect((await screen.findByTestId("today-hero-headline")).textContent).toBe(
      "Brak danych z zegarka",
    );
    expect(textOf("today-hero-status")).toBe("Brak danych");
    expect(screen.getByTestId("today-status-missing")).toBeTruthy();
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

  it("hides the check-in and assistant cards from Dziś", async () => {
    renderSignedIn(<TodayStack />, nothingLogged);

    await screen.findByTestId("today-hero-headline");

    expect(screen.queryByTestId("check-in-prompt")).toBeNull();
    expect(screen.queryByTestId("today-assistant")).toBeNull();
  });

  it("groups metrics into Poza normą and W normie and opens the MetricHistory timeline on tap", async () => {
    const today = dayKey(0);

    renderToday(
      { ...noDiagnostics, getDailyCockpit: (day) => Effect.succeed(watchedDay(day)) },
      {
        telemetry: {
          ...noTelemetry,
          getBiomarkerSeries: () => Effect.succeed(sampleSeries(today)),
        },
      },
    );

    expect(await screen.findByTestId("today-metrics-card")).toBeTruthy();
    expect(textOf("today-metrics-subtitle")).toBe("1 z 3 metryk w normie z ostatnich 60 dni");
    expect(screen.getByTestId("today-metrics-out").textContent).toContain("HRV nocne");
    expect(screen.getByTestId("today-metrics-out").textContent).toContain("Tętno spoczynkowe");
    expect(screen.getByTestId("today-metrics-in").textContent).toContain("Sen");
    expect(textOf("today-metric-hrv-value")).toBe("31 ms");
    expect(textOf("today-metric-hrv-norm")).toBe("norma 33–41");

    tap("today-metric-hrv");

    expect(await screen.findByTestId("metric-history-screen")).toBeTruthy();
    expect(textOf("metric-history-title")).toBe("HRV nocne");
    expect(textOf("metric-history-hero-value")).toBe("31 ms");
    expect(screen.getByTestId("metric-history-chart")).toBeTruthy();
    expect(screen.getByTestId("metric-history-nights")).toBeTruthy();

    tap("metric-history-range-60");
    expect(screen.getByTestId("metric-history-range-60").getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("shows the no-tonight-data banner with watch sync button and collecting norm text", async () => {
    let synced = 0;

    renderToday(
      { ...noDiagnostics, getDailyCockpit: (day) => Effect.succeed(emptyDayEvidence(day)) },
      {
        telemetry: {
          ...noTelemetry,
          syncNow: Effect.sync(() => {
            synced += 1;

            return new SyncSummary({
              provider: "garmin",
              range: { from: dayKey(2), to: dayKey(0) },
              syncedDays: 1,
              syncedActivities: 0,
              syncedAt: DateTime.nowUnsafe(),
            });
          }),
        },
      },
    );

    expect(await screen.findByTestId("today-metrics-empty-banner")).toBeTruthy();
    expect(textOf("today-metric-hrv-value")).toBe("Brak");
    expect(textOf("today-metric-skin_temperature_deviation-norm")).toBe("norma po 7 nocach, są 3");

    await act(async () => tap("today-sync-watch"));

    await waitFor(() => expect(synced).toBe(1));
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
