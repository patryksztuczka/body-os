import type { BodyMeasurementsInput } from "@body-os/client-runtime/body";
import type { NutritionGoalChange } from "@body-os/client-runtime/nutrition";
import {
  EnergyBalance,
  EnergyExpenditure,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import { foodDayOf } from "@body-os/domain/nutrition/food-day";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Day } from "@body-os/domain/telemetry/day";
import { createStaticNavigation, useNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect } from "effect";
import { Pressable, Text } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { dayOf, localNow } from "../shared/local-now.ts";
import { clientsWith, noCheckIns, noDiagnostics } from "../test/clients.ts";
import { renderSignedIn } from "../test/render.tsx";
import { AccountStack } from "./account-stack.tsx";

const today = dayOf(localNow());

const nextDayOf = (day: Day): Day =>
  dayOf(
    DateTime.makeZonedUnsafe(
      DateTime.add(DateTime.makeUnsafe(`${day}T12:00:00.000Z`), { days: 1 }),
      { timeZone: DateTime.zoneMakeLocal() },
    ),
  );

const tomorrow = nextDayOf(today);

const goalOf = (calories: number, referenceWeight: number, proteinPerKilogram = 2) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram,
    referenceWeight,
    pace: null,
    appliesFrom: today,
    setAt: DateTime.makeUnsafe("2026-12-06T08:00:00.000Z"),
    targets: derivedTargets({ calories, proteinPerKilogram, referenceWeight }),
  });

const balanceWithWeight = (weightTrendKg: number) =>
  new EnergyBalance({
    from: today,
    to: today,
    windowDays: 28,
    days: [],
    fullDays: 5,
    weighIns: 4,
    averageIntake: 2200,
    weightTrendKg,
    weightTrendChangeKg: null,
    expenditure: EnergyExpenditure.cases.BelowMinimumSample.make({
      minimumFullDays: 14,
      minimumWeighIns: 8,
    }),
    startingGoal: new GoalProposal({
      pace: null,
      calories: 2450,
      proteinPerKilogram: 2,
      referenceWeight: weightTrendKg,
      targets: derivedTargets({
        calories: 2450,
        proteinPerKilogram: 2,
        referenceWeight: weightTrendKg,
      }),
    }),
  });

const Home = () => {
  const navigation = useNavigation();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => navigation.navigate("Account")}
      testID="home"
    >
      <Text>home</Text>
    </Pressable>
  );
};

const TestApp = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    screens: {
      Home,
      Account: { screen: AccountStack, options: { presentation: "modal" } },
    },
  }),
);

const tap = async (testID: string) => {
  const control = await screen.findByTestId(testID);

  await act(async () => {
    fireEvent.click(control);
  });
};

describe("AccountStack", () => {
  it("opens Account modal, revises weight and goal from today, returns to Account, and closes to Home", async () => {
    let currentGoal = goalOf(2200, 82, 2);
    let tomorrowGoal: NutritionGoal | null = goalOf(2400, 82, 2);
    const weighInCalls: Array<BodyMeasurementsInput> = [];
    const goalCalls: Array<NutritionGoalChange> = [];

    renderSignedIn(
      <TestApp />,
      clientsWith(
        noCheckIns,
        {
          ...noDiagnostics,
          getEnergyBalance: () => Effect.succeed(balanceWithWeight(currentGoal.referenceWeight)),
        },
        undefined,
        {
          getFoodDay: (day) =>
            Effect.sync(() =>
              foodDayOf({
                day,
                entries: [],
                goal: day === tomorrow ? (tomorrowGoal ?? currentGoal) : currentGoal,
                closedAt: null,
              }),
            ),
          setNutritionGoal: (change) =>
            Effect.sync(() => {
              goalCalls.push(change);
              currentGoal = goalOf(
                change.calories,
                change.referenceWeight,
                change.proteinPerKilogram,
              );
              tomorrowGoal = null;

              return currentGoal;
            }),
        },
        undefined,
        undefined,
        {
          logBodyMeasurement: (input) =>
            Effect.sync(() => {
              weighInCalls.push(input);

              return { weighIns: input.weighIns ?? [], circumferences: [] };
            }),
        },
      ),
    );

    await tap("home");

    expect(await screen.findByTestId("account-screen")).toBeTruthy();
    expect(await screen.findByTestId("account-goal-calories")).toBeTruthy();
    expect(screen.getByTestId("account-goal-calories").textContent).toBe("2 200");
    expect(screen.getByTestId("account-goal-tomorrow").textContent).toContain("2 400 kcal");

    await tap("account-revise-goal");

    expect(await screen.findByTestId("revise-goal-screen")).toBeTruthy();

    await act(async () => {
      fireEvent.change(screen.getByTestId("revise-goal-weight"), { target: { value: "80,5" } });
      fireEvent.change(screen.getByTestId("revise-goal-calories-input"), {
        target: { value: "2300" },
      });
    });

    await tap("revise-goal-protein-18");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));

    expect(weighInCalls).toHaveLength(1);
    expect(weighInCalls[0]?.weighIns?.[0]?.weightKg).toBe(80.5);
    expect(goalCalls[0]).toStrictEqual({
      day: today,
      calories: 2300,
      proteinPerKilogram: 1.8,
      referenceWeight: 80.5,
      pace: null,
      effective: "today",
    });

    await waitFor(() =>
      expect(screen.getByTestId("account-goal-calories").textContent).toBe("2 300"),
    );
    expect(screen.queryByTestId("account-goal-tomorrow")).toBeNull();

    await tap("account-close");

    expect(screen.queryByTestId("account-screen")).toBeNull();
    expect(screen.getByTestId("home")).toBeTruthy();
  });

  it("shows empty goal state and lets user set a goal from Account", async () => {
    renderSignedIn(
      <TestApp />,
      clientsWith(
        noCheckIns,
        { ...noDiagnostics, getEnergyBalance: () => Effect.succeed(balanceWithWeight(80)) },
        undefined,
        {
          getFoodDay: (day) =>
            Effect.succeed(foodDayOf({ day, entries: [], goal: null, closedAt: null })),
        },
      ),
    );

    await tap("home");

    expect(await screen.findByTestId("account-goal-empty")).toBeTruthy();
    expect(screen.getByTestId("account-goal-status").textContent).toBe("Nie ustawiono");
    expect(screen.getByTestId("account-revise-goal").textContent).toBe("Ustaw cel");
  });
});
