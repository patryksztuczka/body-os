import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import { RegistryProvider } from "@effect/atom-react";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen } from "@testing-library/react";
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { Pressable, Text } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderOnPhone } from "../../../test/render.tsx";
import { foodScanner } from "../api/food-scanner.atoms.ts";
import type { FoodScanner, ScannerAccess, ScannerCameraProps } from "../api/food-scanner.ts";
import { useFoodFlows } from "../food-flows.ts";
import type { TextLine } from "../label-parser.ts";
import { CONFIRMATIONS, STUCK_AFTER_MS } from "../label-scan.ts";
import { dayAgo, foodInMemory, startingGoal } from "../testing/food-in-memory.ts";
import type { FoodCalls } from "../testing/food-in-memory.ts";
import { linesOf, twarogPolttlusty } from "../testing/label-texts.ts";
import { AddFoodStack } from "./add-food-stack.tsx";
import { NutritionFlows } from "./nutrition-flows.tsx";

const FRAME_MS = 250;

const unknownBarcode = "5900820000165";

const twarog = linesOf(twarogPolttlusty.text);

const caloriesOnly = linesOf(`
  Wartość odżywcza          w 100 g        w porcji 50 g
  Wartość energetyczna      548 kJ         274 kJ
                            131 kcal       66 kcal
`);

type Recording = { lines: ReadonlyArray<TextLine>; at: number };

const recording: Recording = { lines: [], at: 0 };

const Camera = ({ mode, onBarcode, onText, testID }: ScannerCameraProps) => (
  <Pressable
    accessibilityRole="button"
    onPress={() => {
      if (mode === "barcode") {
        onBarcode?.({ payload: unknownBarcode, symbology: "ean13" });

        return;
      }

      recording.at += FRAME_MS;
      onText?.({ lines: recording.lines, at: recording.at });
    }}
    testID={testID}
  >
    <Text>camera</Text>
  </Pressable>
);

const scannerWith = (access: ScannerAccess): FoodScanner => ({
  access: Effect.succeed(access),
  Camera,
});

const Start = () => {
  const flows = useFoodFlows();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => flows.addFood({ day: dayAgo(1), meal: "dinner" })}
      testID="start"
    >
      <Text>start</Text>
    </Pressable>
  );
};

const App = createStaticNavigation(
  createNativeStackNavigator({
    layout: ({ children }) => <NutritionFlows>{children}</NutritionFlows>,
    screenOptions: { headerShown: false },
    screens: { Start, FoodAdd: AddFoodStack },
  }),
);

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

const text = (testID: string) => screen.getByTestId(testID).textContent;

const valueOf = (testID: string) => screen.getByTestId(testID).getAttribute("value");

const feed = async (lines: ReadonlyArray<TextLine>, frames: number) => {
  recording.lines = lines;

  for (let frame = 0; frame < frames; frame += 1) {
    await tap("food-label-camera");
  }
};

const openApp = async (access: ScannerAccess, calls: FoodCalls = []) => {
  recording.at = 0;
  renderOnPhone(
    <RegistryProvider
      initialValues={[
        Atom.initialValue(
          clientLayer,
          clientsWith(
            noCheckIns,
            noDiagnostics,
            undefined,
            foodInMemory([], startingGoal(2200), calls, [], { recents: [], catalog: [] }),
          ),
        ),
        Atom.initialValue(foodScanner, scannerWith(access)),
      ]}
    >
      <App />
    </RegistryProvider>,
  );

  await tap("start");
  await screen.findByTestId("food-add-label");
};

const openLabelScanner = async (access: ScannerAccess) => {
  await openApp(access);
  await tap("food-add-label");
  await screen.findByTestId("food-label-screen");
};

describe("LabelScannerScreen", () => {
  it("reads the label live and confirms each field before it opens the form", async () => {
    await openLabelScanner("ready");

    expect(text("food-label-state")).toBe("Etykieta · czytam na żywo");
    expect(text("food-label-count")).toBe("0 z 5");
    expect(text("food-label-hint")).toBe("Skieruj aparat na tabelę wartości odżywczych");
    expect(screen.getByTestId("food-label-save").getAttribute("aria-disabled")).toBe("true");

    await feed(twarog, CONFIRMATIONS - 1);

    expect(text("food-label-count")).toBe("0 z 5");
    expect(text("food-label-value-protein")).toBe("potwierdzam…");
    expect(text("food-label-hint")).toBe("Trzymaj nieruchomo, jeszcze chwila");
    expect(screen.getByTestId("food-label-highlight-protein")).toBeTruthy();

    await feed(twarog, 1);

    expect(text("food-label-count")).toBe("5 z 5");
    expect(text("food-label-value-basis")).toBe("na 100 g");
    expect(text("food-label-value-calories")).toBe("131 kcal");
    expect(text("food-label-value-protein")).toBe("19 g");
    expect(text("food-label-value-carbohydrates")).toBe("3,5 g");
    expect(text("food-label-value-fat")).toBe("4 g");
    expect(text("food-label-value-extras")).toBe("cukry, sól i inne");
    expect(text("food-label-field-extras")).toContain("+3");
    expect(screen.queryByTestId("food-label-hint")).toBeNull();

    await tap("food-label-save");
    await screen.findByTestId("food-product-screen");

    expect(valueOf("food-product-calories")).toBe("131");
    expect(valueOf("food-product-protein")).toBe("19");
    expect(screen.getByTestId("food-product-read-protein")).toBeTruthy();
    expect(screen.getByTestId("food-product-basis-g").getAttribute("aria-selected")).toBe("true");

    await tap("food-product-extras-edit");

    expect(valueOf("food-product-salt")).toBe("0,1");
    expect(screen.getByTestId("food-product-read-saturated-fat")).toBeTruthy();
  });

  it("carries over only confirmed fields when the User types the rest", async () => {
    await openLabelScanner("ready");
    await feed(caloriesOnly, CONFIRMATIONS);
    await feed(twarog, CONFIRMATIONS - 1);

    expect(text("food-label-count")).toBe("2 z 5");

    await tap("food-label-type");
    await screen.findByTestId("food-product-screen");

    expect(valueOf("food-product-calories")).toBe("131");
    expect(valueOf("food-product-protein")).toBe("");
    expect(screen.queryByTestId("food-product-read-protein")).toBeNull();
    expect(screen.getByTestId("food-product-read-calories")).toBeTruthy();
  });

  it("says it cannot read the label, then scans again or opens the form with the gaps", async () => {
    await openLabelScanner("ready");
    await feed(caloriesOnly, STUCK_AFTER_MS / FRAME_MS + CONFIRMATIONS);

    expect(text("food-label-state")).toBe("Etykieta · nie mogę odczytać");
    expect(text("food-label-hint")).toBe(
      "Odblask na folii. Włącz latarkę albo przechyl opakowanie.",
    );
    expect(text("food-label-count")).toBe("2 z 5");
    expect(text("food-label-value-protein")).toBe("nieczytelne");
    expect(text("food-label-value-fat")).toBe("nieczytelne");
    expect(screen.queryByTestId("food-label-save")).toBeNull();

    await tap("food-label-again");

    expect(text("food-label-count")).toBe("0 z 5");
    expect(text("food-label-state")).toBe("Etykieta · czytam na żywo");

    await feed(caloriesOnly, STUCK_AFTER_MS / FRAME_MS + CONFIRMATIONS);
    await tap("food-label-fill-missing");
    await screen.findByTestId("food-product-screen");

    expect(valueOf("food-product-calories")).toBe("131");
    expect(valueOf("food-product-protein")).toBe("");
    expect(valueOf("food-product-fat")).toBe("");
  });

  it("keeps the scanned code when an unknown code leads to the label", async () => {
    const calls: FoodCalls = [];

    await openApp("ready", calls);
    await tap("food-add-barcode");
    await screen.findByTestId("food-scanner-screen");
    await tap("food-scanner-camera");
    await screen.findByTestId("food-scanner-unknown");
    await tap("food-scanner-unknown-scan-label");
    await screen.findByTestId("food-label-screen");
    await feed(twarog, CONFIRMATIONS);
    await tap("food-label-save");
    await screen.findByTestId("food-product-screen");

    expect(text("food-product-barcode")).toBe(unknownBarcode);
    expect(text("food-product-barcode-source")).toBe("ze skanu");
  });

  it("opens from the switch on the barcode scanner", async () => {
    await openApp("ready");
    await tap("food-add-barcode");
    await screen.findByTestId("food-scanner-screen");
    await tap("food-scanner-mode-label");

    expect(await screen.findByTestId("food-label-screen")).toBeTruthy();
  });

  it("lets the User type the label when the camera is off or cannot read text", async () => {
    await openLabelScanner("denied");

    expect(screen.getByTestId("food-label-denied")).toBeTruthy();
    expect(screen.getByTestId("food-label-open-settings")).toBeTruthy();
    expect(text("food-label-state")).toBe("Aparat wyłączony");

    await tap("food-label-no-camera-type");

    expect(await screen.findByTestId("food-product-screen")).toBeTruthy();
  });

  it("says when this iPhone cannot scan", async () => {
    await openLabelScanner("unsupported");

    expect(screen.getByTestId("food-label-unsupported").textContent).toContain(
      "Ten aparat nie czyta etykiet",
    );
    expect(screen.queryByTestId("food-label-open-settings")).toBeNull();
  });
});
