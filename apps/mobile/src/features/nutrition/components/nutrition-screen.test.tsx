import { Connectivity } from "@body-os/client-runtime/connectivity";
import { layerWithFoodJournal } from "@body-os/client-runtime/nutrition";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Effect, Layer, SubscriptionRef } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { foodJournalStoreLayer } from "../api/food-journal-sqlite.ts";
import { FoodFlowsProvider, unbuiltFoodFlows } from "../food-flows.ts";
import type { FoodFlows } from "../food-flows.ts";
import {
  dayAgo,
  entryOf,
  foodInMemory,
  productOf,
  startingGoal,
} from "../testing/food-in-memory.ts";
import type { FoodCalls } from "../testing/food-in-memory.ts";
import { phoneDatabase } from "../testing/phone-database.ts";
import { FoodEntryScreen } from "./food-entry-screen.tsx";
import { MealScreen } from "./meal-screen.tsx";
import { NutritionScreen } from "./nutrition-screen.tsx";

const FoodStack = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: { Food: NutritionScreen, FoodMeal: MealScreen, FoodEntry: FoodEntryScreen },
  }),
);

const today = dayAgo(0);

const yesterday = dayAgo(1);

const oatsSpec = {
  id: "11111111-1111-4111-8111-111111111111",
  day: today,
  meal: "breakfast",
  time: "7:55",
  name: "Owsianka",
  amount: 300,
  kcalPer100: 100,
  proteinPer100: 5,
} as const;

const oats = entryOf(oatsSpec);

const skyr = entryOf({
  id: "22222222-2222-4222-8222-222222222222",
  day: yesterday,
  meal: "dinner",
  time: "19:10",
  name: "Skyr naturalny",
  amount: 150,
  kcalPer100: 60,
  proteinPer100: 11,
});

const recordingFlows = (opened: Array<string>): FoodFlows => ({
  ...unbuiltFoodFlows,
  addFood: ({ day, meal }) => opened.push(`add ${day} ${meal}`),
  saveMealAsRecipe: ({ day, meal }) => opened.push(`recipe ${day} ${meal}`),
  openExpenditure: (day) => opened.push(`expenditure ${day}`),
  setGoal: () => opened.push("goal"),
});

const renderFood = (
  nutrition: ReturnType<typeof foodInMemory>,
  flows: FoodFlows = unbuiltFoodFlows,
) =>
  renderSignedIn(
    <FoodFlowsProvider value={flows}>
      <FoodStack />
    </FoodFlowsProvider>,
    clientsWith(noCheckIns, noDiagnostics, undefined, nutrition),
  );

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

const text = (testID: string) => screen.getByTestId(testID).textContent;

describe("NutritionScreen", () => {
  it("shows what is left of the goal, the protein and the meals of today", async () => {
    renderFood(foodInMemory([oats], startingGoal(2350)));

    expect(await screen.findByTestId("food-day-hero-open")).toBeTruthy();
    expect(text("food-day-title")).toMatch(/^Dziś, /);
    expect(text("food-day-figure")).toBe("2\u00a0050 kcal");
    expect(text("food-day-eaten")).toContain("Zjedzone 300 z 2\u00a0350");
    expect(text("food-day-protein")).toContain("15");
    expect(text("food-day-meal-breakfast")).toContain("Owsianka");
    expect(text("food-day-meal-breakfast")).toMatch(/Owsianka300$/);
    expect(screen.queryByTestId("food-day-next")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("asks for a goal before the first meal and hands it to the goal flow", async () => {
    const opened: Array<string> = [];
    renderFood(foodInMemory([], null), recordingFlows(opened));

    await screen.findByTestId("food-day-goal-prompt");
    expect(screen.getByTestId("food-day-hero-noGoal")).toBeTruthy();
    expect(screen.queryByTestId("food-day-macros")).toBeNull();

    await tap("food-day-set-goal");

    expect(opened).toStrictEqual(["goal"]);
  });

  it("says how far over the goal the day went", async () => {
    const feast = entryOf({ ...oatsSpec, amount: 1500 });
    renderFood(foodInMemory([feast], startingGoal(1200)));

    expect(await screen.findByTestId("food-day-hero-over")).toBeTruthy();
    expect(text("food-day-figure")).toBe("300 kcal");
  });

  it("hands the eaten line to the expenditure flow", async () => {
    const opened: Array<string> = [];
    renderFood(foodInMemory([oats], startingGoal(2350)), recordingFlows(opened));

    await screen.findByTestId("food-day-eaten");
    await tap("food-day-eaten");

    expect(opened).toStrictEqual([`expenditure ${today}`]);
  });

  it("goes back to yesterday, closes it and opens it again", async () => {
    const calls: FoodCalls = [];
    renderFood(foodInMemory([oats, skyr], startingGoal(2350), calls));

    await screen.findByTestId("food-day-hero-open");
    await tap("food-day-previous");

    await screen.findByTestId("food-day-evening");
    expect(text("food-day-title")).toMatch(/^Wczoraj, /);
    expect(text("food-day-meal-dinner")).toContain("Skyr naturalny");

    await tap("food-day-close");

    expect(await screen.findByTestId("food-day-hero-closed")).toBeTruthy();
    expect(text("food-day-reopen")).toContain("Cel 2\u00a0350 · otwórz ponownie");
    expect(screen.queryByTestId("food-day-evening")).toBeNull();

    await tap("food-day-reopen");

    expect(await screen.findByTestId("food-day-hero-open")).toBeTruthy();
    expect(calls).toStrictEqual([`close ${yesterday}`, `reopen ${yesterday}`]);
  });
});

describe("MealScreen", () => {
  it("deletes an entry only after the undo window and brings it back on Cofnij", async () => {
    const calls: FoodCalls = [];
    renderFood(foodInMemory([oats], startingGoal(2350), calls));

    await screen.findByTestId("food-day-meal-breakfast");
    await tap("food-day-meal-breakfast");
    await screen.findByTestId("food-meal-screen");

    await tap(`food-meal-entry-delete-${oats.id}`);

    expect(await screen.findByTestId("food-undo-bar")).toBeTruthy();
    expect(text("food-undo-bar")).toContain("Usunięto: Owsianka");
    expect(screen.queryByTestId(`food-meal-entry-${oats.id}`)).toBeNull();

    await tap("food-undo");

    expect(await screen.findByTestId(`food-meal-entry-${oats.id}`)).toBeTruthy();
    expect(screen.queryByTestId("food-undo-bar")).toBeNull();
    expect(calls).toStrictEqual([]);
  });

  it("moves the meal to another time", async () => {
    const calls: FoodCalls = [];
    renderFood(foodInMemory([oats], startingGoal(2350), calls));

    await screen.findByTestId("food-day-meal-breakfast");
    await tap("food-day-meal-breakfast");
    await tap("food-meal-change-time");

    fireEvent.change(screen.getByTestId("food-time-clock"), { target: { value: "8:30" } });
    await tap("food-time-done");

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatch(new RegExp(`^meal-time ${today} breakfast ${today}T08:30:00`));
  });
});

describe("FoodEntryScreen", () => {
  it("changes the amount of an entry and saves only the change", async () => {
    const calls: FoodCalls = [];
    renderFood(foodInMemory([oats], startingGoal(2350), calls));

    await screen.findByTestId("food-day-meal-breakfast");
    await tap("food-day-meal-breakfast");
    await screen.findByTestId(`food-meal-entry-${oats.id}`);
    await tap(`food-meal-entry-${oats.id}`);

    await screen.findByTestId("food-entry-portion");
    expect(screen.getByTestId("food-entry-save").getAttribute("aria-disabled")).toBe("true");

    await tap("food-entry-more");

    expect(screen.getByTestId<HTMLInputElement>("food-entry-quantity").value).toBe("310");
    expect(text("food-entry-change")).toContain("+10");

    await tap("food-entry-save");

    await waitFor(() =>
      expect(calls).toStrictEqual([`update ${oats.id} {"amount":310,"serving":null}`]),
    );
    expect(await screen.findByTestId("food-meal-screen")).toBeTruthy();
  });

  it("says the phone is offline and from when its data is, and keeps the day on screen", async () => {
    const network = Effect.runSync(SubscriptionRef.make(true));

    const phone = Layer.mergeAll(
      foodJournalStoreLayer(Effect.sync(phoneDatabase)),
      Layer.succeed(Connectivity, Connectivity.of({ online: SubscriptionRef.changes(network) })),
    );

    renderSignedIn(
      <FoodFlowsProvider value={unbuiltFoodFlows}>
        <FoodStack />
      </FoodFlowsProvider>,
      layerWithFoodJournal(
        clientsWith(noCheckIns, noDiagnostics, undefined, foodInMemory([oats], startingGoal(2350))),
        phone,
      ),
    );

    expect(await screen.findByTestId("food-day-hero-open")).toBeTruthy();
    expect(screen.queryByTestId("food-day-offline")).toBeNull();

    await act(async () => {
      Effect.runSync(SubscriptionRef.set(network, false));
    });

    expect(await screen.findByTestId("food-day-offline")).toBeTruthy();
    expect(text("food-day-offline")).toMatch(/^Bez sieci · dane z \d{1,2}:\d{2}$/);
    expect(text("food-day-offline-note")).toBe(
      "Nowe wpisy zapiszę na telefonie i wyślę, gdy wróci zasięg.",
    );
    expect(text("food-day-figure")).toBe("2\u00a0050 kcal");
  });

  it("shows the verified badge and attribution for a logged verified Catalog Product", async () => {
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

    const appleEntry = entryOf({
      id: "44444444-4444-4444-8444-444444444444",
      day: today,
      meal: "breakfast",
      time: "8:15",
      name: "Jabłko",
      amount: 180,
      kcalPer100: 52,
      proteinPer100: 0.3,
      barcode: "jablko",
    });

    renderFood(
      foodInMemory([appleEntry], startingGoal(2350), [], [], { recents: [], catalog: [apple] }),
    );

    await screen.findByTestId("food-day-meal-breakfast");
    await tap("food-day-meal-breakfast");
    await screen.findByTestId(`food-meal-entry-${appleEntry.id}`);
    await tap(`food-meal-entry-${appleEntry.id}`);

    expect(await screen.findByTestId("food-entry-verified")).toBeTruthy();
    expect(text("food-entry-verified")).toBe("Zweryfikowany");
    expect(text("food-entry-details")).toBe("ANSES Ciqual 2025");
  });
});
