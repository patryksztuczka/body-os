import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { BodyClient, BodyUnavailableError } from "@body-os/client-runtime/body";
import type { BodyClientApi, BodyMeasurementsInput } from "@body-os/client-runtime/body";
import { CheckIns, Drinks } from "@body-os/client-runtime/context";
import { DiagnosticsClient } from "@body-os/client-runtime/diagnostics";
import { McpClientDirectory, SignInMethodsClient } from "@body-os/client-runtime/identity";
import { NutritionClient } from "@body-os/client-runtime/nutrition";
import { TrainingClient } from "@body-os/client-runtime/training";
import {
  BodyAndLabs,
  CircumferenceSummary,
  WeightSummary,
  WeightTrendPoint,
} from "@body-os/domain/body/body-and-labs";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import type { BodyProfile as BodyProfileType } from "@body-os/domain/body/body-profile";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import {
  AssessedLabPanel,
  AssessedLabResult,
  BiomarkerCode,
  Bounds,
  LabPanelId,
} from "@body-os/domain/body/lab-panel";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { RegistryProvider } from "@effect/atom-react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { appleHealthLayer } from "../api/apple-health.atoms.ts";
import { AppleHealth } from "../api/apple-health.ts";
import { BodyScreen } from "./body-screen.tsx";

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
  }),
  circumferences: new CircumferenceSummary({
    latest: [new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 86 })],
    history: [new Circumference({ day: Day.make("2026-12-05"), site: "waist", centimetres: 86 })],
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
  readonly reads: { count: number };
};

const fakeBody = (body: BodyAndLabs, overrides: Partial<BodyClientApi> = {}) => {
  const recorded: Recorded = { measurements: [], profiles: [], reads: { count: 0 } };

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
    ...overrides,
  });

  return { client, recorded };
};

const renderBody = (
  client: BodyClientApi,
  appleHealth: Layer.Layer<AppleHealth> = AppleHealth.layerUnavailable,
) =>
  render(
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
          ),
        ),
        Atom.initialValue(appleHealthLayer, appleHealth),
      ]}
    >
      <BodyScreen />
    </RegistryProvider>,
  );

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

const saved = async (testID: string) =>
  (
    await screen.findByText(
      "Zapisano.",
      { selector: `[data-testid="${testID}"]` },
      { timeout: 2000 },
    )
  ).textContent;

describe("BodyScreen", () => {
  it("shows the Weight Trend, its Weekly Change, WHtR and the US Navy Estimate", async () => {
    renderBody(fakeBody(tracked).client);

    expect((await screen.findByTestId("body-weight-trend-kg")).textContent).toBe("82,8 kg");
    expect(screen.getByTestId("body-weekly-change").textContent).toBe("−0,32 kg/tydz.");
    expect(screen.getByTestId("body-weight-latest").textContent).toBe("Ostatnie ważenie 82,4 kg");
    expect(screen.getByTestId("body-weight-chart").getAttribute("aria-label")).toBe(
      "Trend wagi z 2 ważeń, od 82,4 do 83,1 kg",
    );
    expect(screen.getByTestId("body-whtr").textContent).toBe("0,48");
    expect(screen.getByTestId("body-us-navy").textContent).toBe("17,2%");
  });

  it("saves a manual Weigh-in after a pause and keeps correcting the same one", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    type("body-weigh-in-weight", "81,9");

    expect(await saved("body-weigh-in-status")).toBe("Zapisano.");
    expect(recorded.reads.count).toBe(2);

    type("body-weigh-in-weight", "82,1");

    await waitFor(() => expect(recorded.measurements).toHaveLength(2), { timeout: 2000 });

    const weighIns = recorded.measurements.flatMap((input) => input.weighIns ?? []);

    expect(weighIns.map(({ weightKg, source }) => [weightKg, source])).toStrictEqual([
      [81.9, "manual"],
      [82.1, "manual"],
    ]);
    expect(new Set(weighIns.map(({ takenAt }) => DateTime.formatIso(takenAt))).size).toBe(1);
  });

  it("refuses a weight outside what a scale can show", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    type("body-weigh-in-weight", "8");
    fireEvent.blur(screen.getByTestId("body-weigh-in-weight"));

    expect(screen.getByTestId("body-weigh-in-status").textContent).toBe(
      "Podaj wagę od 20 do 400 kg, np. 82,4.",
    );
    expect(recorded.measurements).toStrictEqual([]);
  });

  it("logs the waist and the control Circumferences for today", async () => {
    const { client, recorded } = fakeBody(tracked);
    renderBody(client);
    await screen.findByTestId("body-weight-trend-kg");

    type("body-circumference-waist", "85,5");
    type("body-circumference-neck", "39");

    expect(await saved("body-circumferences-status")).toBe("Zapisano.");

    const today = DateTime.formatIsoDate(
      DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }),
    );

    expect(
      recorded.measurements.flatMap((input) =>
        (input.circumferences ?? []).map((saved) => [saved.day, saved.site, saved.centimetres]),
      ),
    ).toStrictEqual([
      [today, "waist", 85.5],
      [today, "neck", 39],
    ]);
  });

  it("saves the body profile WHtR needs", async () => {
    const { client, recorded } = fakeBody(empty);
    renderBody(client);

    expect(
      await screen.findByText("Uzupełnij dane ciała, żeby policzyć WHtR i US Navy."),
    ).toBeTruthy();

    type("body-profile-height", "176");
    fireEvent.click(screen.getByTestId("body-profile-sex-female"));

    expect(await saved("body-profile-status")).toBe("Zapisano.");
    expect(recorded.profiles.map(({ heightCm, sex }) => [heightCm, sex])).toStrictEqual([
      [176, "female"],
    ]);
  });

  it("shows only what to measure while WHtR and US Navy cannot be counted", async () => {
    renderBody(fakeBody(empty).client);

    expect(
      await screen.findByText("Uzupełnij dane ciała, żeby policzyć WHtR i US Navy."),
    ).toBeTruthy();
    expect(screen.queryByTestId("body-whtr")).toBeNull();
    expect(screen.queryByTestId("body-us-navy")).toBeNull();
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
});
