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
import { dayAgo, foodInMemory, productOf, startingGoal } from "../testing/food-in-memory.ts";
import type { FoodCalls } from "../testing/food-in-memory.ts";
import { AddFoodStack } from "./add-food-stack.tsx";
import { NutritionFlows } from "./nutrition-flows.tsx";

const twarog = productOf({
  barcode: "5900820000028",
  name: "Twaróg półtłusty",
  brand: "Pilos",
  kcalPer100: 106,
  proteinPer100: 18,
  servings: [{ name: "Opakowanie", amount: 250 }],
});

const unknownBarcode = "5900820000165";

const Camera = ({ onBarcode, testID }: ScannerCameraProps) => (
  <Pressable
    accessibilityRole="button"
    onPress={() => onBarcode?.({ payload: twarog.barcode, symbology: "ean13" })}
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

const type = async (testID: string, value: string) => {
  await act(async () => {
    fireEvent.change(screen.getByTestId(testID), { target: { value } });
  });
};

const openScanner = async (access: ScannerAccess, calls: FoodCalls = []) => {
  renderOnPhone(
    <RegistryProvider
      initialValues={[
        Atom.initialValue(
          clientLayer,
          clientsWith(
            noCheckIns,
            noDiagnostics,
            undefined,
            foodInMemory([], startingGoal(2200), calls, [], { recents: [], catalog: [twarog] }),
          ),
        ),
        Atom.initialValue(foodScanner, scannerWith(access)),
      ]}
    >
      <App />
    </RegistryProvider>,
  );

  await tap("start");
  await screen.findByTestId("food-add-barcode");
  await tap("food-add-barcode");
  await screen.findByTestId("food-scanner-screen");
};

const typeBarcode = async (barcode: string) => {
  await type("food-scanner-code", barcode);
  await tap("food-scanner-code-search");
};

describe("BarcodeScannerScreen", () => {
  it("opens the Catalog Product it reads from the camera", async () => {
    await openScanner("ready");

    expect(screen.getByTestId("food-scanner-state").textContent).toContain("szukam");

    await tap("food-scanner-camera");

    expect((await screen.findByTestId("food-serving-name")).textContent).toBe(twarog.name);
  });

  it("asks for the code when the camera is denied and checks its last digit", async () => {
    await openScanner("denied");

    expect(screen.getByTestId("food-scanner-denied")).toBeTruthy();
    expect(screen.getByTestId("food-scanner-open-settings")).toBeTruthy();

    await type("food-scanner-code", "590082000016");

    expect(screen.getByTestId("food-scanner-code-count").textContent).toBe("12 z 13");

    await type("food-scanner-code", "5900820000166");

    expect(screen.getByTestId("food-scanner-code-check-digit")).toBeTruthy();
    expect(screen.getByTestId("food-scanner-code-search").getAttribute("aria-disabled")).toBe(
      "true",
    );
  });

  it("creates a Personal Product for an unknown code and finds it by that code next time", async () => {
    const calls: FoodCalls = [];

    await openScanner("denied", calls);
    await typeBarcode(unknownBarcode);

    expect((await screen.findByTestId("food-scanner-unknown")).textContent).toContain(
      unknownBarcode,
    );

    await tap("food-scanner-unknown-type");
    await screen.findByTestId("food-product-screen");

    expect(screen.getByTestId("food-product-barcode").textContent).toBe(unknownBarcode);
    expect(screen.getByTestId("food-product-barcode-source").textContent).toBe("wpisany");

    await type("food-product-name", "Serek wiejski");
    await type("food-product-calories", "97");
    await type("food-product-protein", "11");
    await type("food-product-carbohydrates", "2");
    await type("food-product-fat", "5");
    await tap("food-product-save");

    expect((await screen.findByTestId("food-serving-name")).textContent).toBe("Serek wiejski");
    expect(calls).toContain(`create Serek wiejski ${unknownBarcode} 97`);

    await tap("food-serving-screen-back");
    await screen.findByTestId("food-add-barcode");
    await tap("food-add-barcode");
    await screen.findByTestId("food-scanner-screen");
    await typeBarcode(unknownBarcode);

    expect((await screen.findByTestId("food-serving-name")).textContent).toBe("Serek wiejski");
  });

  it("corrects a Catalog Product into a Personal Product with the same code", async () => {
    const calls: FoodCalls = [];

    await openScanner("ready", calls);
    await tap("food-scanner-camera");
    await screen.findByTestId("food-serving-correct");
    await tap("food-serving-correct");
    await screen.findByTestId("food-product-screen");

    expect(screen.getByTestId("food-product-title").textContent).toBe("Popraw dane produktu");
    expect(screen.getByTestId("food-product-barcode-source").textContent).toBe("z bazy");

    await type("food-product-calories", "108");
    await tap("food-product-save");

    expect((await screen.findByTestId("food-serving-name")).textContent).toBe(twarog.name);
    expect(calls).toContain(`create ${twarog.name} ${twarog.barcode} 108`);
  });

  it("marks the values that do not add up and saves nothing", async () => {
    const calls: FoodCalls = [];

    await openScanner("denied", calls);
    await typeBarcode(unknownBarcode);
    await screen.findByTestId("food-scanner-unknown");
    await tap("food-scanner-unknown-type");
    await screen.findByTestId("food-product-screen");

    await type("food-product-name", "Serek wiejski");
    await type("food-product-calories", "300");
    await type("food-product-protein", "11");
    await type("food-product-carbohydrates", "2");
    await type("food-product-fat", "5");
    await tap("food-product-save");

    expect(screen.getByTestId("food-product-problem").textContent).toContain("300");
    expect(calls.some((call) => call.startsWith("create"))).toBe(false);
  });
});
