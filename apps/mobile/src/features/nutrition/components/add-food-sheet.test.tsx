import { NutritionUnavailableError } from "@body-os/client-runtime/nutrition";
import { LoggedServing } from "@body-os/domain/nutrition/food-entry";
import { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { ServingName } from "@body-os/domain/nutrition/serving";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { Pressable, Text } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { eatenAtOn } from "../clock.ts";
import { useFoodFlows } from "../food-flows.ts";
import {
  dayAgo,
  entryOf,
  foodInMemory,
  productOf,
  startingGoal,
} from "../testing/food-in-memory.ts";
import type { FoodCalls, FoodShelf } from "../testing/food-in-memory.ts";
import { AddFoodStack } from "./add-food-stack.tsx";
import { NutritionFlows } from "./nutrition-flows.tsx";

const yesterday = dayAgo(1);

const skyr = productOf({
  barcode: "4056489000017",
  name: "Skyr Natural",
  brand: "Milbona",
  kcalPer100: 63,
  proteinPer100: 11,
  servings: [{ name: "Kubek", amount: 150 }],
});

const twarog = productOf({
  barcode: "5900820000028",
  name: "Twaróg półtłusty",
  brand: "Pilos",
  kcalPer100: 133,
  proteinPer100: 18,
  servings: [{ name: "Opakowanie", amount: 250 }],
});

const apple = productOf({
  barcode: "jablko",
  name: "Jabłko",
  brand: null,
  kcalPer100: 52,
  proteinPer100: 0.3,
  servings: [{ name: "Sztuka", amount: 180 }],
  verified: true,
  attribution: "ANSES Ciqual 2025",
});

const recentSkyr = new RecentFood({
  food: skyr,
  amount: 300,
  serving: new LoggedServing({ name: ServingName.make("Kubek"), count: 2 }),
  lastEatenAt: eatenAtOn(dayAgo(3), { hours: 20, minutes: 5 }),
});

const shelf: FoodShelf = { recents: [recentSkyr], catalog: [skyr, twarog, apple] };

const Start = () => {
  const flows = useFoodFlows();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => flows.addFood({ day: yesterday, meal: "dinner" })}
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

const dinnerAt = (hours: number, minutes: number) =>
  DateTime.formatIsoOffset(eatenAtOn(yesterday, { hours, minutes }));

const openSheet = async (calls: FoodCalls, entries = [entryOf(lastNight)], catalogDown = false) => {
  const nutrition = foodInMemory(entries, startingGoal(2200), calls, [], shelf);

  renderSignedIn(
    <App />,
    clientsWith(
      noCheckIns,
      noDiagnostics,
      undefined,
      catalogDown
        ? {
            ...nutrition,
            searchProducts: () =>
              Effect.fail(new NutritionUnavailableError({ reason: "catalog down" })),
          }
        : nutrition,
    ),
  );

  await tap("start");
  await screen.findByTestId("food-add-meal");
};

const lastNight = {
  id: "33333333-3333-4333-8333-333333333333",
  day: dayAgo(2),
  meal: "dinner",
  time: "19:30",
  name: "Kasza gryczana",
  amount: 200,
  kcalPer100: 110,
  proteinPer100: 4,
} as const;

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

const text = (testID: string) => screen.getByTestId(testID).textContent;

const quantity = () => screen.getByTestId<HTMLInputElement>("food-serving-quantity").value;

const findOne = async (testID: string) => {
  await screen.findByTestId(testID);

  return testID;
};

describe("AddFoodSheet", () => {
  it("logs a Recent Food with its last serving in one tap", async () => {
    const calls: FoodCalls = [];
    await openSheet(calls);

    expect(text("food-add-meal")).toContain("Kolacja");
    await screen.findByTestId("food-add-recent-catalog-4056489000017");
    await tap("food-add-recent-catalog-4056489000017-add");

    await waitFor(() => expect(calls).toStrictEqual([`log dinner ${dinnerAt(19, 0)} 300 Kubekx2`]));
    expect(await screen.findByTestId("food-added-summary")).toBeTruthy();
    expect(text("food-added-summary")).toBe("Dodano 189 kcal · Skyr Natural");
  });

  it("finds a product, takes its serving and logs it at the meal's time", async () => {
    const calls: FoodCalls = [];
    await openSheet(calls);

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "twar" } });
    });
    await screen.findByTestId("food-search-catalog-catalog-5900820000028");
    expect(text("food-search-catalog-title")).toContain("1");
    await tap("food-search-catalog-catalog-5900820000028");

    await screen.findByTestId("food-serving-screen");
    expect(text("food-serving-name")).toBe("Twaróg półtłusty");
    await tap("food-serving-more");
    expect(text("food-serving-add")).toContain("Dodaj do kolacji");
    await tap("food-serving-add");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatch(new RegExp(`^log dinner ${dinnerAt(19, 0).replace("+", "\\+")} `));
    expect(calls[0]).toMatch(/ Opakowaniex/);
  });

  it("shows only the product added last and hides it on undo", async () => {
    const calls: FoodCalls = [];
    await openSheet(calls);

    await tap(await findOne("food-add-recent-catalog-4056489000017-add"));
    expect(await screen.findByTestId("food-added-summary")).toBeTruthy();

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "twar" } });
    });
    await tap(await findOne("food-search-catalog-catalog-5900820000028"));
    await tap(await findOne("food-serving-add"));

    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() =>
      expect(text("food-added-summary")).toBe("Dodano 333 kcal · Twaróg półtłusty"),
    );

    await tap("food-added-undo");

    await waitFor(() => expect(screen.queryByTestId("food-added-bar")).toBeNull());
  });

  it("starts a serving at one after grams and takes a typed number of servings", async () => {
    const calls: FoodCalls = [];
    await openSheet(calls);

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "twar" } });
    });
    await tap(await findOne("food-search-catalog-catalog-5900820000028"));
    await screen.findByTestId("food-serving-screen");

    await tap("food-serving-unit-basis");
    await act(async () => {
      fireEvent.change(screen.getByTestId("food-serving-quantity"), { target: { value: "700" } });
    });
    await tap("food-serving-unit-serving-0");

    expect(quantity()).toBe("1");

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-serving-quantity"), { target: { value: "3" } });
    });
    await tap("food-serving-add");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatch(/ 750 Opakowaniex3$/);
  });

  it("keeps what the user ate before when the catalog does not answer", async () => {
    await openSheet([], [entryOf(lastNight)], true);

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "sky" } });
    });

    expect(await screen.findByTestId("food-search-failed")).toBeTruthy();
    expect(screen.getByTestId("food-search-eaten-catalog-4056489000017")).toBeTruthy();
    expect(screen.getByTestId("food-search-retry")).toBeTruthy();
  });

  it("says when nothing is starred yet", async () => {
    await openSheet([]);

    await tap("food-add-tab-favourites");

    expect(await screen.findByTestId("food-add-favourites-empty")).toBeTruthy();
  });

  it("copies the chosen items from the day before into the meal", async () => {
    const calls: FoodCalls = [];

    const before = entryOf({
      ...lastNight,
      name: "Skyr Natural",
      amount: 150,
      kcalPer100: 63,
      proteinPer100: 11,
      barcode: skyr.barcode,
    });

    await openSheet(calls, [before]);

    await tap("food-add-yesterday");
    await screen.findByTestId(`food-copy-entry-${before.id}`);
    await tap("food-copy-add");

    await waitFor(() => expect(calls).toStrictEqual([`log dinner ${dinnerAt(19, 0)} 150 -`]));
  });

  it("shows the verified badge and source attribution for a verified product without a slug barcode", async () => {
    await openSheet([]);

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "jab" } });
    });

    await screen.findByTestId("food-search-catalog-catalog-jablko");
    expect(text("food-search-catalog-title")).toBe("Baza produktów · 1");
    expect(text("food-search-catalog-catalog-jablko-verified")).toBe("Zweryfikowany");

    await tap("food-search-catalog-catalog-jablko");
    await screen.findByTestId("food-serving-screen");

    expect(text("food-serving-verified")).toBe("Zweryfikowany");
    expect(text("food-serving-details")).toBe("ANSES Ciqual 2025");
    expect(screen.queryByTestId("food-serving-correct")).toBeNull();
  });

  it("does not show the verified badge on an Open Food Facts product and keeps its correction button", async () => {
    await openSheet([]);

    await act(async () => {
      fireEvent.change(screen.getByTestId("food-add-search"), { target: { value: "twar" } });
    });

    await screen.findByTestId("food-search-catalog-catalog-5900820000028");
    expect(screen.queryByTestId("food-search-catalog-catalog-5900820000028-verified")).toBeNull();

    await tap("food-search-catalog-catalog-5900820000028");
    await screen.findByTestId("food-serving-screen");

    expect(screen.queryByTestId("food-serving-verified")).toBeNull();
    expect(text("food-serving-details")).toBe("Pilos · Open Food Facts · 5900820000028");
    expect(screen.getByTestId("food-serving-correct")).toBeTruthy();
  });
});
