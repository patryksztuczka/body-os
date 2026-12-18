import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient, BodyUnavailableError } from "@body-os/client-runtime/body";
import type {
  BodyClientApi,
  BodyMeasurementsInput,
  DeleteCircumferenceInput,
  DeleteWeighInInput,
  ReplaceCircumferencesInput,
  UpdateWeighInInput,
} from "@body-os/client-runtime/body";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import { McpClientDirectory, SignInMethodsClient } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import { TelemetryClient } from "@body-os/client-runtime/telemetry";
import { TrainingClient } from "@body-os/client-runtime/training";
import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
  WeightTrendPoint,
} from "@body-os/domain/body/body-and-labs";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import type { BodyProfile as BodyProfileType } from "@body-os/domain/body/body-profile";
import { WeighInCoveredByAppleHealthError } from "@body-os/domain/body/body.errors";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import {
  AssessedLabPanel,
  AssessedLabResult,
  BiomarkerCode,
  Bounds,
  LabPanelId,
} from "@body-os/domain/body/lab-panel";
import { BiaReading, WeighIn } from "@body-os/domain/body/weigh-in";
import { RegistryProvider } from "@effect/atom-react";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { describe, expect, it } from "vite-plus/test";

import { appleHealthLayer } from "../api/apple-health.atoms.ts";
import { AppleHealth } from "../api/apple-health.ts";
import { localClockOfUtc } from "../body-history.ts";
import { BodyScreen } from "./body-screen.tsx";
import { CircumferencesHistoryScreen } from "./circumferences-history-screen.tsx";

const BodyStack = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: { Body: BodyScreen, CircumferencesHistory: CircumferencesHistoryScreen },
  }),
);

const PHONE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const weighIn = (takenAt: string, weightKg: number, source: "apple-health" | "manual") =>
  new WeighIn({
    takenAt: DateTime.makeUnsafe(takenAt),
    weightKg,
    source,
    biaReading: Option.none(),
  });

const bounds = (min: number, max: number) =>
  new Bounds({ min: Option.some(min), max: Option.some(max) });

const ferritin = new AssessedLabResult({
  biomarker: BiomarkerCode.make("ferritin"),
  value: 92,
  unit: "ng/ml",
  labRange: Option.some(bounds(30, 400)),
  computed: false,
  optimalRange: Option.some(bounds(50, 150)),
  labRangePosition: Option.some("within"),
  optimalRangePosition: Option.some("within"),
});

const ldl = new AssessedLabResult({
  biomarker: BiomarkerCode.make("ldl-cholesterol"),
  value: 131,
  unit: "mg/dl",
  labRange: Option.some(new Bounds({ min: Option.none(), max: Option.some(115) })),
  computed: false,
  optimalRange: Option.some(new Bounds({ min: Option.none(), max: Option.some(100) })),
  labRangePosition: Option.some("above"),
  optimalRangePosition: Option.some("above"),
});

const tracked = new BodyAndLabs({
  bodyProfile: Option.some(new BodyProfile({ heightCm: 180, sex: "male" })),
  weight: new WeightSummary({
    weightTrend: [
      new WeightTrendPoint({
        weighIn: weighIn("2026-11-28T06:30:00Z", 83.1, "apple-health"),
        trendKg: 83.1,
      }),
      new WeightTrendPoint({
        weighIn: weighIn("2026-12-05T06:30:00Z", 82.4, "apple-health"),
        trendKg: 82.78,
      }),
    ],
    trendKg: Option.some(82.78),
    weeklyChangeKg: Option.some(-0.32),
    supersededWeighIns: [],
  }),
  circumferences: new CircumferenceSummary({
    latest: [new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 84.5 })],
    history: [
      new Circumference({ day: Day.make("2026-11-20"), site: "waist", centimetres: 86 }),
      new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 84.5 }),
    ],
    whtr: Option.some(0.478),
    usNavyEstimatePercent: Option.some(17.24),
  }),
  labPanels: [
    new AssessedLabPanel({
      id: LabPanelId.make("4b8c7b9e-9a54-4f5e-8a0f-5d2b0f8c1a11"),
      day: Day.make("2026-11-20"),
      lab: Option.some("Diagnostyka"),
      note: Option.none(),
      pdfObjectKey: Option.none(),
      results: [ferritin, ldl],
    }),
  ],
});

const empty = new BodyAndLabs({
  bodyProfile: Option.none(),
  weight: new WeightSummary({
    weightTrend: [],
    trendKg: Option.none(),
    weeklyChangeKg: Option.none(),
    supersededWeighIns: [],
  }),
  circumferences: new CircumferenceSummary({
    latest: [],
    history: [],
    whtr: Option.none(),
    usNavyEstimatePercent: Option.none(),
  }),
  labPanels: [],
});

type Recorded = {
  readonly measurements: Array<BodyMeasurementsInput>;
  readonly profiles: Array<BodyProfileType>;
  readonly replacedCircumferences: Array<ReplaceCircumferencesInput>;
  readonly deletedCircumferences: Array<DeleteCircumferenceInput>;
  readonly updatedWeighIns: Array<UpdateWeighInInput>;
  readonly deletedWeighIns: Array<DeleteWeighInInput>;
  readonly reads: { count: number };
};

const fakeBody = (body: BodyAndLabs, overrides: Partial<BodyClientApi> = {}) => {
  const recorded: Recorded = {
    measurements: [],
    profiles: [],
    replacedCircumferences: [],
    deletedCircumferences: [],
    updatedWeighIns: [],
    deletedWeighIns: [],
    reads: { count: 0 },
  };

  const client = BodyClient.of({
    getBodyAndLabs: Effect.sync(() => {
      recorded.reads.count += 1;

      return body;
    }),
    logBodyMeasurement: (input) =>
      Effect.sync(() => {
        recorded.measurements.push(input);

        return { weighIns: input.weighIns ?? [], circumferences: input.circumferences ?? [] };
      }),
    setBodyProfile: (input) =>
      Effect.sync(() => {
        const profile = new BodyProfile(input);
        recorded.profiles.push(profile);

        return profile;
      }),
    logLabResults: () => Effect.die("not used on this screen"),
    replaceCircumferencesForDay: (input) =>
      Effect.sync(() => {
        recorded.replacedCircumferences.push(input);
        const day = Option.getOrElse(input.targetDay, () => input.day);

        return input.circumferences.map(
          ({ site, centimetres }) => new Circumference({ day, site, centimetres }),
        );
      }),
    deleteCircumference: (input) =>
      Effect.sync(() => {
        recorded.deletedCircumferences.push(input);
      }),
    updateWeighIn: (input) =>
      Effect.sync(() => {
        recorded.updatedWeighIns.push(input);

        return input.weighIn;
      }),
    deleteWeighIn: (input) =>
      Effect.sync(() => {
        recorded.deletedWeighIns.push(input);
      }),
    ...overrides,
  });

  return { client, recorded };
};

const renderBody = (
  client: BodyClientApi,
  appleHealth: Layer.Layer<AppleHealth> = AppleHealth.layerUnavailable,
) =>
  render(
    <SafeAreaProvider initialMetrics={PHONE_METRICS}>
      <RegistryProvider
        initialValues={[
          Atom.initialValue(
            clientLayer,
            Layer.mergeAll(
              Layer.succeed(BodyClient, client),
              Layer.mock(CheckIns, {}),
              Layer.mock(DiagnosticsClient, {}),
              Layer.mock(TrainingClient, {}),
              Layer.mock(NutritionClient, {}),
              Layer.mock(Drinks, {}),
              Layer.mock(SignInMethodsClient, {}),
              Layer.mock(McpClientDirectory, {}),
              Layer.mock(TelemetryClient, {}),
            ),
          ),
          Atom.initialValue(appleHealthLayer, appleHealth),
        ]}
      >
        <BodyStack />
      </RegistryProvider>
    </SafeAreaProvider>,
  );

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

describe("BodyScreen", () => {
  it("shows the unified Weight Trend card, Circumferences deltas, WHtR, US Navy and profile summary", async () => {
    renderBody(fakeBody(tracked).client);

    expect((await screen.findByTestId("body-weight-trend-kg")).textContent).toBe("82,8 kg");
    expect(screen.getByTestId("body-weekly-change").textContent).toBe("−0,32 kg");
    expect(screen.getByTestId("body-weight-latest").textContent).toContain("82,4 kg");
    expect(screen.getByTestId("body-weight-latest").textContent).toContain("z Apple Health");
    expect(screen.getByTestId("body-weight-chart").getAttribute("aria-label")).toBe(
      "Trend wagi z 2 ważeń, od 82,4 do 83,1 kg",
    );
    expect(screen.getByTestId("body-whtr").textContent).toBe("0,48");
    expect(screen.getByTestId("body-us-navy").textContent).toBe("17,2%");
    expect(screen.getByTestId("body-profile-summary").textContent).toBe(
      "Dane ciała: 180 cm, mężczyzna",
    );
    expect(screen.getByTestId("body-site-waist-value").textContent).toBe("84,5 cm");
    expect(screen.getByTestId("body-site-waist-delta").textContent).toBe("−1,5 cm");
  });

  it("opens Nowe ważenie sheet and saves a manual weigh-in", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    fireEvent.click(screen.getByTestId("body-weigh-in-open"));
    expect(await screen.findByTestId("weigh-in-sheet")).toBeTruthy();

    type("body-weigh-in-weight", "81,9");
    await act(async () => {
      fireEvent.click(screen.getByTestId("weigh-in-sheet-save"));
    });

    await waitFor(() => expect(recorded.measurements).toHaveLength(1));
    const weighIns = recorded.measurements.flatMap((input) => input.weighIns ?? []);

    expect(weighIns.map(({ weightKg, source }) => [weightKg, source])).toStrictEqual([
      [81.9, "manual"],
    ]);
  });

  it("offers to correct the Apple Health Weigh-in when it refuses a manual one", async () => {
    const fromScale = weighIn("2026-12-05T06:30:00Z", 82.4, "apple-health");

    const { client, recorded } = fakeBody(tracked, {
      logBodyMeasurement: (input) =>
        Effect.fail(
          new WeighInCoveredByAppleHealthError({
            takenAt: input.weighIns?.[0]?.takenAt ?? fromScale.takenAt,
            appleHealthWeighIn: fromScale,
          }),
        ),
    });

    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    fireEvent.click(screen.getByTestId("body-weigh-in-open"));
    type("body-weigh-in-weight", "82,0");
    await act(async () => {
      fireEvent.click(screen.getByTestId("weigh-in-sheet-save"));
    });

    expect((await screen.findByTestId("body-weigh-in-status")).textContent).toBe(
      `O ${localClockOfUtc(fromScale.takenAt)} jest już ważenie z Apple Health: 82,4 kg. Popraw je zamiast dodawać nowe.`,
    );

    fireEvent.click(screen.getByTestId("weigh-in-sheet-edit-apple-health"));

    expect(await screen.findByText("Edytuj ważenie")).toBeTruthy();
    expect(screen.getByTestId("body-weigh-in-weight").getAttribute("value")).toBe("82,4");
    expect(screen.getByTestId("weigh-in-sheet-apple-health-time").textContent).toBe(
      "Dzień i godzinę tego ważenia zapisała waga w Apple Health. Poprawić możesz tylko wagę.",
    );

    type("body-weigh-in-weight", "82,1");
    await act(async () => {
      fireEvent.click(screen.getByTestId("weigh-in-sheet-save"));
    });

    await waitFor(() => expect(recorded.updatedWeighIns).toHaveLength(1));
    expect(recorded.updatedWeighIns[0]).toStrictEqual({
      originalTakenAt: fromScale.takenAt,
      weighIn: weighIn("2026-12-05T06:30:00Z", 82.1, "apple-health"),
    });
  });

  it("shows the time of an Apple Health Weigh-in without letting it change", async () => {
    renderBody(fakeBody(tracked).client);
    await screen.findByTestId("body-weight-latest");

    fireEvent.click(screen.getByTestId("body-weight-latest"));
    await screen.findByTestId("weigh-in-sheet");

    fireEvent.click(screen.getByTestId("weigh-in-sheet-time"));
    fireEvent.click(screen.getByTestId("weigh-in-sheet-day"));

    expect(screen.getByTestId("weigh-in-sheet-time").getAttribute("role")).toBeNull();
    expect(screen.queryByTestId("weigh-in-time-input")).toBeNull();
    expect(screen.queryByTestId("weigh-in-day-prev")).toBeNull();
    expect(screen.getByTestId("weigh-in-sheet-apple-health-time")).toBeTruthy();
  });

  it("lets the time of a manual Weigh-in change", async () => {
    const manual = new BodyAndLabs({
      bodyProfile: tracked.bodyProfile,
      weight: new WeightSummary({
        weightTrend: [
          new WeightTrendPoint({
            weighIn: weighIn("2026-12-05T06:30:00Z", 82.4, "manual"),
            trendKg: 82.4,
          }),
        ],
        trendKg: Option.some(82.4),
        weeklyChangeKg: Option.none(),
        supersededWeighIns: [],
      }),
      circumferences: tracked.circumferences,
      labPanels: tracked.labPanels,
    });

    renderBody(fakeBody(manual).client);
    await screen.findByTestId("body-weight-latest");

    fireEvent.click(screen.getByTestId("body-weight-latest"));
    await screen.findByTestId("weigh-in-sheet");
    fireEvent.click(screen.getByTestId("weigh-in-sheet-time"));

    expect(screen.getByTestId("weigh-in-time-input")).toBeTruthy();
    expect(screen.queryByTestId("weigh-in-sheet-apple-health-time")).toBeNull();
  });

  it("refuses a weight outside what a scale can show", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    fireEvent.click(screen.getByTestId("body-weigh-in-open"));
    type("body-weigh-in-weight", "8");
    fireEvent.click(screen.getByTestId("weigh-in-sheet-save"));

    expect(screen.getByTestId("body-weigh-in-status").textContent).toBe(
      "Podaj wagę od 20 do 400 kg, np. 82,4.",
    );
    expect(recorded.measurements).toStrictEqual([]);
  });

  it("opens Nowy pomiar sheet, updates plural save button and logs new Circumferences", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    fireEvent.click(screen.getByTestId("body-circumferences-add"));
    expect(await screen.findByTestId("circumferences-sheet")).toBeTruthy();

    type("body-circumference-waist", "84,0");
    type("body-circumference-neck", "38,5");

    expect(screen.getByTestId("circumferences-sheet-save").textContent).toBe("Zapisz 2 obwody");

    await act(async () => {
      fireEvent.click(screen.getByTestId("circumferences-sheet-save"));
    });

    const today = DateTime.formatIsoDate(
      DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }),
    );

    await waitFor(() => expect(recorded.measurements).toHaveLength(1));
    expect(
      recorded.measurements.flatMap((input) =>
        (input.circumferences ?? []).map((saved) => [saved.day, saved.site, saved.centimetres]),
      ),
    ).toStrictEqual([
      [today, "waist", 84],
      [today, "neck", 38.5],
    ]);
  });

  it("opens Dane ciała sheet from Zmień and saves profile", async () => {
    const { client, recorded } = fakeBody(empty);
    renderBody(client);
    await screen.findByTestId("body-profile-edit");

    fireEvent.click(screen.getByTestId("body-profile-edit"));
    expect(await screen.findByTestId("body-profile-sheet")).toBeTruthy();

    type("body-profile-height", "176");
    fireEvent.click(screen.getByTestId("body-profile-sex-female"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("body-profile-sheet-save"));
    });

    await waitFor(() => expect(recorded.profiles).toHaveLength(1));
    expect(recorded.profiles.map(({ heightCm, sex }) => [heightCm, sex])).toStrictEqual([
      [176, "female"],
    ]);
  });

  it("navigates to Historia obwodów and displays chart and chronological log", async () => {
    renderBody(fakeBody(tracked).client);
    await screen.findByTestId("body-circumferences-history");

    fireEvent.click(screen.getByTestId("body-circumferences-history"));

    expect(await screen.findByTestId("circumferences-history-screen")).toBeTruthy();
    expect(screen.getByTestId("circumferences-history-hero-value").textContent).toBe("84,5 cm");
    expect(screen.getByTestId("circumferences-history-total-change").textContent).toBe("−1,5 cm");
    expect(screen.getByTestId("circumferences-history-row-2026-12-05")).toBeTruthy();
    expect(screen.getByTestId("circumferences-history-row-2026-11-20")).toBeTruthy();
  });

  it("says Apple Health is unavailable instead of failing where HealthKit is missing", async () => {
    const { client, recorded } = fakeBody(empty);
    renderBody(client);
    await screen.findByTestId("body-weight-trend");

    fireEvent.click(screen.getByTestId("body-apple-health-action"));

    expect(
      await screen.findByText(
        "Apple Health jest niedostępne na tym urządzeniu, na przykład w symulatorze. Zapisz ważenie ręcznie.",
      ),
    ).toBeTruthy();
    expect(recorded.measurements).toStrictEqual([]);
  });

  it("sends the Weigh-ins Apple Health holds to Body", async () => {
    const { client, recorded } = fakeBody(empty);

    const fromScale = [
      weighIn("2026-12-04T06:30:00.000Z", 82.6, "apple-health"),
      weighIn("2026-12-05T06:29:00.000Z", 82.4, "apple-health"),
    ];

    renderBody(
      client,
      Layer.succeed(
        AppleHealth,
        AppleHealth.of({ weighInsSince: () => Effect.succeed(fromScale) }),
      ),
    );
    await screen.findByTestId("body-weight-trend");

    fireEvent.click(screen.getByTestId("body-apple-health-action"));

    expect(await screen.findByText("Zsynchronizowane ważenia: 2.")).toBeTruthy();
    expect(recorded.measurements).toStrictEqual([{ weighIns: fromScale }]);
  });

  it("places each Lab Result against its Optimal Range and its Lab Range", async () => {
    renderBody(fakeBody(tracked).client);
    await screen.findByTestId("body-weight-trend-kg");

    fireEvent.click(screen.getByTestId("body-view-lab-panels"));

    expect(screen.getByTestId("body-lab-panel-2026-11-20").textContent).toContain("Diagnostyka");
    expect(screen.getByTestId("lab-result-2026-11-20-ferritin-value").textContent).toBe("92 ng/ml");
    expect(screen.getByTestId("lab-result-2026-11-20-ferritin-standing").textContent).toBe(
      "Optymalnie",
    );
    expect(
      screen.getByTestId("lab-result-2026-11-20-ldl-cholesterol").getAttribute("aria-label"),
    ).toBe("Cholesterol LDL: 131 mg/dl, Poza normą");
    expect(screen.getByTestId("lab-result-2026-11-20-ldl-cholesterol").textContent).toContain(
      "Optymalny ≤ 100 · Lab. ≤ 115",
    );
    expect(screen.queryByTestId("body-weigh-ins")).toBeNull();
  });

  it("draws the body cards as skeletons while the body loads", async () => {
    renderBody(fakeBody(tracked, { getBodyAndLabs: Effect.never }).client);

    expect(await screen.findByTestId("body-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("body-weight-trend")).toBeNull();

    fireEvent.click(screen.getByTestId("body-view-lab-panels"));

    expect(screen.getByTestId("body-skeleton")).toBeTruthy();
    expect(screen.queryByTestId("body-lab-panels")).toBeNull();
  });

  it("offers a retry when the api cannot answer", async () => {
    const { client } = fakeBody(empty, {
      getBodyAndLabs: Effect.fail(new BodyUnavailableError({ reason: "503" })),
    });

    renderBody(client);

    expect((await screen.findByTestId("body-unavailable")).textContent).toContain(
      "Nie udało się wczytać pomiarów: 503",
    );
    expect(screen.getByTestId("body-retry")).toBeTruthy();
  });

  it("opens Edytuj pomiar from Popraw, updates one site and clears another via replaceCircumferencesForDay", async () => {
    const withMultipleSites = new BodyAndLabs({
      bodyProfile: tracked.bodyProfile,
      weight: tracked.weight,
      circumferences: new CircumferenceSummary({
        latest: [
          new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 84.5 }),
          new Circumference({ day: Day.make("2026-12-05"), site: "neck", centimetres: 38.5 }),
        ],
        history: [
          new Circumference({ day: Day.make("2026-11-20"), site: "waist", centimetres: 86 }),
          new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 84.5 }),
          new Circumference({ day: Day.make("2026-12-05"), site: "neck", centimetres: 38.5 }),
        ],
        whtr: Option.some(0.478),
        usNavyEstimatePercent: Option.some(17.24),
      }),
      labPanels: tracked.labPanels,
    });

    const { client, recorded } = fakeBody(withMultipleSites);
    renderBody(client);
    await screen.findByTestId("body-circumferences-edit");

    fireEvent.click(screen.getByTestId("body-circumferences-edit"));
    expect(await screen.findByTestId("circumferences-sheet")).toBeTruthy();
    expect(screen.getByText("Edytuj pomiar")).toBeTruthy();
    expect(screen.getByTestId("body-circumference-waist").getAttribute("value")).toBe("84,5");
    expect(screen.getByTestId("body-circumference-neck").getAttribute("value")).toBe("38,5");

    type("body-circumference-waist", "84,0");
    type("body-circumference-neck", "");

    await act(async () => {
      fireEvent.click(screen.getByTestId("circumferences-sheet-save"));
    });

    await waitFor(() => expect(recorded.replacedCircumferences).toHaveLength(1));
    expect(recorded.replacedCircumferences[0]).toStrictEqual({
      day: Day.make("2026-12-05"),
      targetDay: Option.none(),
      circumferences: [{ site: "waist", centimetres: 84 }],
    });
  });

  it("edits and deletes a past measurement from Historia obwodów", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-circumferences-history");

    fireEvent.click(screen.getByTestId("body-circumferences-history"));
    fireEvent.click(await screen.findByTestId("circumferences-history-row-2026-11-20"));

    expect(await screen.findByTestId("circumferences-sheet")).toBeTruthy();
    expect(screen.getByText("Edytuj pomiar")).toBeTruthy();
    expect(screen.getByTestId("body-circumference-waist").getAttribute("value")).toBe("86,0");

    fireEvent.click(screen.getByTestId("circumferences-sheet-delete"));
    expect(screen.getByTestId("circumferences-sheet-delete-confirm-box")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByTestId("circumferences-sheet-delete-confirm"));
    });

    await waitFor(() => expect(recorded.deletedCircumferences).toHaveLength(1));
    expect(recorded.deletedCircumferences[0]).toStrictEqual({
      day: Day.make("2026-11-20"),
      site: Option.none(),
    });
  });

  it("sends targetDay when moving a measurement to another day in edit mode", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-circumferences-edit");

    fireEvent.click(screen.getByTestId("body-circumferences-edit"));
    await screen.findByTestId("circumferences-sheet");

    fireEvent.click(screen.getByTestId("circumferences-sheet-day"));
    fireEvent.click(screen.getByTestId("circumferences-day-prev"));

    await act(async () => {
      fireEvent.click(screen.getByTestId("circumferences-sheet-save"));
    });

    await waitFor(() => expect(recorded.replacedCircumferences).toHaveLength(1));
    expect(recorded.replacedCircumferences[0]).toStrictEqual({
      day: Day.make("2026-12-05"),
      targetDay: Option.some(Day.make("2026-12-04")),
      circumferences: [{ site: "waist", centimetres: 84.5 }],
    });
  });

  it("edits and deletes the latest weigh-in while preserving originalTakenAt, source and biaReading", async () => {
    const bia = Option.some(
      new BiaReading({
        bodyFatPercent: Option.some(17.4),
        muscleMassKg: Option.some(64.2),
        waterPercent: Option.some(59.1),
      }),
    );

    const latestWithBia = new WeighIn({
      takenAt: DateTime.makeUnsafe("2026-12-05T06:30:45.000Z"),
      weightKg: 82.4,
      source: "apple-health",
      biaReading: bia,
    });

    const withBia = new BodyAndLabs({
      bodyProfile: tracked.bodyProfile,
      weight: new WeightSummary({
        weightTrend: [
          new WeightTrendPoint({
            weighIn: weighIn("2026-11-28T06:30:00Z", 83.1, "apple-health"),
            trendKg: 83.1,
          }),
          new WeightTrendPoint({
            weighIn: latestWithBia,
            trendKg: 82.78,
          }),
        ],
        trendKg: Option.some(82.78),
        weeklyChangeKg: Option.some(-0.32),
        supersededWeighIns: [],
      }),
      circumferences: tracked.circumferences,
      labPanels: tracked.labPanels,
    });

    const { client, recorded } = fakeBody(withBia);
    renderBody(client);
    await screen.findByTestId("body-weight-latest");

    fireEvent.click(screen.getByTestId("body-weight-latest"));
    expect(await screen.findByTestId("weigh-in-sheet")).toBeTruthy();
    expect(screen.getByText("Edytuj ważenie")).toBeTruthy();
    expect(screen.getByTestId("body-weigh-in-weight").getAttribute("value")).toBe("82,4");

    type("body-weigh-in-weight", "82,0");

    await act(async () => {
      fireEvent.click(screen.getByTestId("weigh-in-sheet-save"));
    });

    await waitFor(() => expect(recorded.updatedWeighIns).toHaveLength(1));
    expect(recorded.updatedWeighIns[0]).toStrictEqual({
      originalTakenAt: latestWithBia.takenAt,
      weighIn: new WeighIn({
        takenAt: latestWithBia.takenAt,
        weightKg: 82,
        source: "apple-health",
        biaReading: bia,
      }),
    });

    fireEvent.click(screen.getByTestId("body-weight-latest"));
    await screen.findByTestId("weigh-in-sheet");
    fireEvent.click(screen.getByTestId("weigh-in-sheet-delete"));
    expect(screen.getByTestId("weigh-in-sheet-delete-confirm-box")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByTestId("weigh-in-sheet-delete-confirm"));
    });

    await waitFor(() => expect(recorded.deletedWeighIns).toHaveLength(1));
    expect(recorded.deletedWeighIns[0]).toStrictEqual({
      takenAt: latestWithBia.takenAt,
    });
  });

  it("hides Popraw when there are no circumferences yet", async () => {
    renderBody(fakeBody(empty).client);
    await screen.findByTestId("body-circumferences-add");

    expect(screen.queryByTestId("body-circumferences-edit")).toBeNull();
  });
});
