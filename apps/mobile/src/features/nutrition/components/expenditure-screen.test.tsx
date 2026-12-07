import type { DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import type { NutritionClientApi } from "@body-os/client-runtime/nutrition";
import {
  EnergyBalance,
  EnergyBalanceDay,
  EnergyExpenditure,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import {
  FoodDayGuidance,
  FoodDayHint,
  MealCutoff,
} from "@body-os/domain/diagnostics/food-day-guidance";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { nextDay } from "../calendar.ts";
import { eatenAtOn } from "../clock.ts";
import { dayAgo, entryOf, foodInMemory, startingGoal } from "../testing/food-in-memory.ts";
import { ExpenditureScreen } from "./expenditure-screen.tsx";
import { FoodFlowsLayout } from "./food-flows-layout.tsx";
import { MealScreen } from "./meal-screen.tsx";
import { NutritionScreen } from "./nutrition-screen.tsx";

const FoodStack = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screenLayout: ({ children }) => <FoodFlowsLayout>{children}</FoodFlowsLayout>,
    screens: { Food: NutritionScreen, FoodMeal: MealScreen, FoodExpenditure: ExpenditureScreen },
  }),
);

const today = dayAgo(0);

const yesterday = dayAgo(1);

const WINDOW_DAYS = 28;

const proposalOf = (pace: Pace | null, calories: number, proteinPerKilogram = 2) =>
  new GoalProposal({
    pace,
    calories,
    proteinPerKilogram,
    referenceWeight: 82,
    targets: derivedTargets({ calories, proteinPerKilogram, referenceWeight: 82 }),
  });

const windowOf = (fullDays: number) =>
  Array.from({ length: WINDOW_DAYS }, (_, index) => {
    const daysAgo = WINDOW_DAYS - 1 - index;

    return new EnergyBalanceDay({
      day: dayAgo(daysAgo),
      calories: daysAgo < fullDays + 1 ? 2300 : 0,
      full: daysAgo > 0 && daysAgo <= fullDays,
      goalCalories: null,
    });
  });

const balanceOf = (
  fullDays: number,
  expenditure: EnergyExpenditure,
  startingGoal: GoalProposal | null,
) =>
  new EnergyBalance({
    from: dayAgo(WINDOW_DAYS - 1),
    to: today,
    windowDays: WINDOW_DAYS,
    days: windowOf(fullDays),
    fullDays,
    weighIns: 4,
    averageIntake: 2360,
    weightTrendKg: 82,
    weightTrendChangeKg: -0.3,
    expenditure,
    startingGoal,
  });

const collecting = balanceOf(
  5,
  EnergyExpenditure.cases.BelowMinimumSample.make({ minimumFullDays: 14, minimumWeighIns: 8 }),
  proposalOf(null, 2450),
);

const estimated = balanceOf(
  24,
  EnergyExpenditure.cases.Estimated.make({
    calories: 2630,
    goalProposals: [proposalOf(0, 2650), proposalOf(-0.25, 2350), proposalOf(-0.5, 2100)],
  }),
  proposalOf(null, 2450),
);

const goalsFrom = (calls: Array<string>): Partial<NutritionClientApi> => ({
  setNutritionGoal: (change) =>
    Effect.sync(() => {
      calls.push(JSON.stringify(change));

      return new NutritionGoal({
        calories: change.calories,
        proteinPerKilogram: change.proteinPerKilogram,
        referenceWeight: change.referenceWeight,
        pace: change.pace ?? null,
        appliesFrom: nextDay(change.day),
        setAt: DateTime.makeUnsafe("2026-12-06T20:00:00.000Z"),
        targets: derivedTargets(change),
      });
    }),
});

const renderFood = (
  balance: EnergyBalance,
  nutrition: Partial<NutritionClientApi>,
  diagnostics: Partial<DiagnosticsClientApi> = {},
) =>
  renderSignedIn(
    <FoodStack />,
    clientsWith(
      noCheckIns,
      { ...noDiagnostics, getEnergyBalance: () => Effect.succeed(balance), ...diagnostics },
      undefined,
      nutrition,
    ),
  );

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

const text = (testID: string) => screen.getByTestId(testID).textContent;

const oats = entryOf({
  id: "11111111-1111-4111-8111-111111111111",
  day: today,
  meal: "breakfast",
  time: "7:55",
  name: "Owsianka",
  amount: 300,
  kcalPer100: 100,
  proteinPer100: 5,
});

describe("ExpenditureScreen", () => {
  it("counts the Full Days before the Minimum Sample and saves a Starting Goal from the sheet", async () => {
    const calls: Array<string> = [];
    renderFood(collecting, { ...foodInMemory([], null), ...goalsFrom(calls) });

    await tap("food-day-set-goal");

    expect(await screen.findByTestId("food-starting-goal-sheet")).toBeTruthy();
    expect(text("food-expenditure-collecting")).toContain("5 z 14 dni");
    expect(text("food-expenditure-full-days")).toBe("5 z 14");
    expect(text("food-expenditure-trend")).toBe("za wcześnie");
    expect(text("food-starting-goal-calories")).toBe("2 450");
    expect(text("food-starting-goal-hint")).toBe("Krok 50 kcal · przy 82 kg zwykle ok. 2 450");

    await tap("food-starting-goal-more");
    await tap("food-starting-goal-protein-18");

    expect(text("food-starting-goal-calories")).toBe("2 500");
    expect(text("food-starting-goal-protein")).toBe("150 g");

    await tap("food-starting-goal-save");

    await waitFor(() =>
      expect(calls).toStrictEqual([
        JSON.stringify({
          day: today,
          calories: 2500,
          proteinPerKilogram: 1.8,
          referenceWeight: 82,
          pace: null,
        }),
      ]),
    );
    expect(await screen.findByTestId("food-screen")).toBeTruthy();
  });

  it("shows the Energy Expenditure past the Minimum Sample and sets the goal for the Pace picked", async () => {
    const calls: Array<string> = [];
    renderFood(estimated, { ...foodInMemory([oats], startingGoal(2400)), ...goalsFrom(calls) });

    await screen.findByTestId("food-day-eaten");
    await tap("food-day-eaten");

    expect(await screen.findByTestId("food-expenditure-estimated")).toBeTruthy();
    expect(text("food-expenditure-figure")).toBe("2 630 kcal");
    expect(text("food-expenditure-legend")).toContain("wydatek 2 630");
    expect(text("food-expenditure-legend")).toContain("cel 2 350");
    expect(text("food-expenditure-full-days")).toBe("24 z 28");
    expect(text("food-expenditure-trend")).toBe("−0,3 kg");
    expect(text("food-expenditure-goal-calories")).toBe("2 350");

    await tap("food-expenditure-pace-50");

    expect(text("food-expenditure-goal-calories")).toBe("2 100");
    expect(text("food-expenditure-legend")).toContain("cel 2 100");
    expect(text("food-expenditure-goal-protein")).toBe("165 g · 2,0 g/kg");

    await tap("food-expenditure-set-goal");

    await waitFor(() =>
      expect(calls).toStrictEqual([
        JSON.stringify({
          day: today,
          calories: 2100,
          proteinPerKilogram: 2,
          referenceWeight: 82,
          pace: -0.5,
        }),
      ]),
    );
    expect(await screen.findByTestId("food-screen")).toBeTruthy();
  });

  it("opens a table of the Days logged on Pokaż liczby", async () => {
    renderFood(estimated, { ...foodInMemory([oats], startingGoal(2400)), ...goalsFrom([]) });

    await screen.findByTestId("food-day-eaten");
    await tap("food-day-eaten");
    await screen.findByTestId("food-expenditure-estimated");

    expect(screen.queryByTestId("food-expenditure-table")).toBeNull();

    await tap("food-expenditure-numbers");

    expect(screen.getByTestId(`food-expenditure-row-${yesterday}`).textContent).toContain("2 300");
    expect(screen.getByTestId(`food-expenditure-row-${today}`).textContent).toContain("niepełny");
  });
});

const guidanceOf = (day: Day, hint: FoodDayHint | null) =>
  new FoodDayGuidance({
    day,
    mealCutoff: new MealCutoff({
      at: eatenAtOn(day, { hours: 20, minutes: 10 }),
      sleepOnsetAt: eatenAtOn(day, { hours: 23, minutes: 10 }),
      label: "Do 20:10 · 3 h przed snem",
      sampleCount: 21,
    }),
    hint,
  });

describe("NutritionScreen guidance", () => {
  it("shows the hint under today's meals and none under a past Day", async () => {
    const lunch = entryOf({
      id: "33333333-3333-4333-8333-333333333333",
      day: yesterday,
      meal: "lunch",
      time: "12:40",
      name: "Kurczak z ryżem",
      amount: 400,
      kcalPer100: 170,
      proteinPer100: 12,
    });

    const breakfast = entryOf({
      id: "44444444-4444-4444-8444-444444444444",
      day: yesterday,
      meal: "breakfast",
      time: "7:55",
      name: "Skyr",
      amount: 200,
      kcalPer100: 60,
      proteinPer100: 11,
    });

    renderFood(estimated, foodInMemory([oats, breakfast, lunch], startingGoal(2350)), {
      getFoodDayGuidance: (day) =>
        Effect.succeed(
          guidanceOf(
            day,
            FoodDayHint.cases.ProteinMissing.make({
              text: "Do celu białka brakuje 69 g. Twaróg albo skyr do kolacji domknie dzień.",
              missingGrams: 69,
              foods: [],
            }),
          ),
        ),
    });

    expect((await screen.findByTestId("food-day-hint-ProteinMissing")).textContent).toBe(
      "Do celu białka brakuje 69 g. Twaróg albo skyr do kolacji domknie dzień.",
    );

    await tap("food-day-previous");

    expect(await screen.findByTestId("food-day-add-dinner")).toBeTruthy();
    expect(text("food-day-add-dinner")).toContain("Do 20:10 · 3 h przed snem");
    expect(screen.queryByTestId("food-day-hint-ProteinMissing")).toBeNull();
  });
});
