import { BodyUnavailableError } from "@body-os/client-runtime/body";
import type { BodyClientApi, BodyMeasurementsInput } from "@body-os/client-runtime/body";
import type { DiagnosticsClientApi } from "@body-os/client-runtime/diagnostics";
import { NutritionUnavailableError } from "@body-os/client-runtime/nutrition";
import type { NutritionClientApi, NutritionGoalChange } from "@body-os/client-runtime/nutrition";
import { WeighInCoveredByAppleHealthError } from "@body-os/domain/body/body.errors";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import {
  EnergyBalance,
  EnergyExpenditure,
  GoalProposal,
} from "@body-os/domain/diagnostics/energy-balance";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { createStaticNavigation, useNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime, Effect, Option } from "effect";
import { Pressable, Text } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { dayAgo, foodInMemory } from "../testing/food-in-memory.ts";
import { ReviseGoalScreen } from "./revise-goal-screen.tsx";

const today = dayAgo(0);

const goalOf = ({
  calories,
  proteinPerKilogram = 2,
  referenceWeight = 82,
  pace = null,
}: {
  readonly calories: number;
  readonly proteinPerKilogram?: number;
  readonly referenceWeight?: number;
  readonly pace?: Pace | null;
}) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram,
    referenceWeight,
    pace,
    appliesFrom: dayAgo(10),
    setAt: DateTime.makeUnsafe("2026-12-01T08:00:00.000Z"),
    targets: derivedTargets({ calories, proteinPerKilogram, referenceWeight }),
  });

const proposalOf = (pace: Pace | null, calories: number, weight = 82) =>
  new GoalProposal({
    pace,
    calories,
    proteinPerKilogram: 2,
    referenceWeight: weight,
    targets: derivedTargets({ calories, proteinPerKilogram: 2, referenceWeight: weight }),
  });

const balanceOf = ({
  weightTrendKg,
  expenditure,
  startingCalories = 2450,
}: {
  readonly weightTrendKg: number | null;
  readonly expenditure: EnergyExpenditure;
  readonly startingCalories?: number | null;
}) =>
  new EnergyBalance({
    from: dayAgo(27),
    to: today,
    windowDays: 28,
    days: [],
    fullDays: 5,
    weighIns: weightTrendKg === null ? 0 : 4,
    averageIntake: 2300,
    weightTrendKg,
    weightTrendChangeKg: null,
    expenditure,
    startingGoal:
      startingCalories === null ? null : proposalOf(null, startingCalories, weightTrendKg ?? 82),
  });

const belowMinimum = EnergyExpenditure.cases.BelowMinimumSample.make({
  minimumFullDays: 14,
  minimumWeighIns: 8,
});

const estimated = EnergyExpenditure.cases.Estimated.make({
  calories: 2630,
  goalProposals: [proposalOf(0, 2650), proposalOf(-0.25, 2350), proposalOf(-0.5, 2100)],
});

const ReviseTestStack = createStaticNavigation(
  createNativeStackNavigator({
    screenOptions: { headerShown: false },
    initialRouteName: "Home",
    screens: {
      Home: () => {
        const navigation = useNavigation();

        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate("Account")}
            testID="open-revise"
          >
            <Text>open</Text>
          </Pressable>
        );
      },
      Account: ReviseGoalScreen,
    },
  }),
);

const tap = async (testID: string) => {
  const control = await screen.findByTestId(testID);

  await act(async () => {
    fireEvent.click(control);
  });
};

const changeInput = async (testID: string, value: string) => {
  const input = await screen.findByTestId(testID);

  await act(async () => {
    fireEvent.change(input, { target: { value } });
  });
};

const textOf = (testID: string) => screen.getByTestId(testID).textContent;

const inputValueOf = (testID: string): string => {
  const element = screen.getByTestId(testID);

  return element instanceof HTMLInputElement ? element.value : "";
};

const openRevise = async ({
  todayGoal,
  balance,
  nutrition = {},
  body = {},
  diagnostics = {},
}: {
  readonly todayGoal: NutritionGoal | null;
  readonly balance: EnergyBalance;
  readonly nutrition?: Partial<NutritionClientApi>;
  readonly body?: Partial<BodyClientApi>;
  readonly diagnostics?: Partial<DiagnosticsClientApi>;
}) => {
  renderSignedIn(
    <ReviseTestStack />,
    clientsWith(
      noCheckIns,
      { ...noDiagnostics, getEnergyBalance: () => Effect.succeed(balance), ...diagnostics },
      undefined,
      { ...foodInMemory([], todayGoal), ...nutrition },
      undefined,
      undefined,
      body,
    ),
  );

  await tap("open-revise");
  await screen.findByTestId("revise-goal-screen");
};

const savedGoalOf = (change: NutritionGoalChange) =>
  new NutritionGoal({
    calories: change.calories,
    proteinPerKilogram: change.proteinPerKilogram,
    referenceWeight: change.referenceWeight,
    pace: change.pace ?? null,
    appliesFrom: change.day,
    setAt: DateTime.makeUnsafe("2026-12-06T20:00:00.000Z"),
    targets: derivedTargets(change),
  });

describe("ReviseGoalScreen", () => {
  it("prefills current goal and weight trend and updates derived targets live", async () => {
    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
    });

    expect(inputValueOf("revise-goal-weight")).toBe("82");
    expect(inputValueOf("revise-goal-calories-input")).toBe("2200");
    expect(textOf("revise-goal-weight-current")).toBe("Aktualny trend wagi z zakładki Ciało.");
    expect(textOf("revise-goal-target-protein")).toBe("165 g");
    expect(textOf("revise-goal-target-fat")).toBe("75 g");
    expect(textOf("revise-goal-target-carbs")).toBe("215 g");
    expect(textOf("revise-goal-target-fibre")).toBe("30 g");

    await changeInput("revise-goal-weight", "80");

    expect(textOf("revise-goal-weigh-in-note")).toBe("Zapiszę też nowe ważenie w zakładce Ciało.");
    expect(textOf("revise-goal-calorie-hint")).toContain("przy 80 kg zwykle ok. 2 400 kcal");

    await tap("revise-goal-apply-hint");

    expect(inputValueOf("revise-goal-calories-input")).toBe("2400");

    await tap("revise-goal-protein-18");

    expect(textOf("revise-goal-target-protein")).toBe("145 g");
    expect(textOf("revise-goal-target-fat")).toBe("70 g");
    expect(textOf("revise-goal-target-carbs")).toBe("300 g");
  });

  it("saves only nutrition goal with effective today when weight is unchanged", async () => {
    const weighInCalls: Array<BodyMeasurementsInput> = [];
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
      body: {
        logBodyMeasurement: (input) =>
          Effect.sync(() => {
            weighInCalls.push(input);

            return { weighIns: input.weighIns ?? [], circumferences: [] };
          }),
      },
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    await tap("revise-goal-calories-more");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));

    expect(weighInCalls).toHaveLength(0);
    expect(goalCalls[0]).toStrictEqual({
      day: today,
      calories: 2250,
      proteinPerKilogram: 2,
      referenceWeight: 82,
      pace: null,
      effective: "today",
    });
    expect(await screen.findByTestId("open-revise")).toBeTruthy();
  });

  it("logs weigh-in before setting nutrition goal when weight changes", async () => {
    const order: Array<string> = [];
    const weighInCalls: Array<BodyMeasurementsInput> = [];
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
      body: {
        logBodyMeasurement: (input) =>
          Effect.sync(() => {
            order.push("body");
            weighInCalls.push(input);

            return { weighIns: input.weighIns ?? [], circumferences: [] };
          }),
      },
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            order.push("nutrition");
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    await changeInput("revise-goal-weight", "79,5");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));

    expect(order).toStrictEqual(["body", "nutrition"]);
    expect(weighInCalls).toHaveLength(1);
    expect(weighInCalls[0]?.weighIns?.[0]?.weightKg).toBe(79.5);
    expect(weighInCalls[0]?.weighIns?.[0]?.source).toBe("manual");
    expect(goalCalls[0]).toStrictEqual({
      day: today,
      calories: 2200,
      proteinPerKilogram: 2,
      referenceWeight: 79.5,
      pace: null,
      effective: "today",
    });
  });

  it("recovers from partial failure by skipping duplicate weigh-in on retry and reusing takenAt when edited", async () => {
    const weighInCalls: Array<BodyMeasurementsInput> = [];
    const goalCalls: Array<NutritionGoalChange> = [];
    let failGoalCount = 2;

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
      body: {
        logBodyMeasurement: (input) =>
          Effect.sync(() => {
            weighInCalls.push(input);

            return { weighIns: input.weighIns ?? [], circumferences: [] };
          }),
      },
      nutrition: {
        setNutritionGoal: (change) => {
          goalCalls.push(change);

          if (failGoalCount > 0) {
            failGoalCount -= 1;

            return Effect.fail(new NutritionUnavailableError({ reason: "serwer niedostępny" }));
          }

          return Effect.succeed(savedGoalOf(change));
        },
      },
    });

    await changeInput("revise-goal-weight", "79");
    await tap("revise-goal-save");

    expect(await screen.findByTestId("revise-goal-failure")).toBeTruthy();
    expect(textOf("revise-goal-failure")).toContain("Waga została zapisana");
    expect(weighInCalls).toHaveLength(1);
    expect(goalCalls).toHaveLength(1);

    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(2));
    expect(weighInCalls).toHaveLength(1);

    await changeInput("revise-goal-weight", "78,5");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(3));
    expect(weighInCalls).toHaveLength(2);
    expect(weighInCalls[1]?.weighIns?.[0]?.weightKg).toBe(78.5);
    expect(weighInCalls[1]?.weighIns?.[0]?.takenAt).toStrictEqual(
      weighInCalls[0]?.weighIns?.[0]?.takenAt,
    );
    expect(await screen.findByTestId("open-revise")).toBeTruthy();
  });

  it("saves the nutrition goal when Apple Health already has a weigh-in at that time", async () => {
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
      body: {
        logBodyMeasurement: () =>
          Effect.fail(
            new WeighInCoveredByAppleHealthError({
              takenAt: DateTime.makeUnsafe("2026-12-18T07:00:00.000Z"),
              appleHealthWeighIn: new WeighIn({
                takenAt: DateTime.makeUnsafe("2026-12-18T06:22:41.318Z"),
                weightKg: 79.4,
                source: "apple-health",
                biaReading: Option.none(),
              }),
            }),
          ),
      },
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    await changeInput("revise-goal-weight", "79,5");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));
    expect(goalCalls[0]?.referenceWeight).toBe(79.5);
    expect(await screen.findByTestId("open-revise")).toBeTruthy();
  });

  it("does not touch nutrition when logging the weigh-in fails", async () => {
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
      body: {
        logBodyMeasurement: () => Effect.fail(new BodyUnavailableError({ reason: "brak sieci" })),
      },
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    await changeInput("revise-goal-weight", "79");
    await tap("revise-goal-save");

    expect(await screen.findByTestId("revise-goal-failure")).toBeTruthy();
    expect(textOf("revise-goal-failure")).toContain("brak sieci");
    expect(goalCalls).toHaveLength(0);
  });

  it("supports pace presets in estimated expenditure mode and clears pace on manual calorie change", async () => {
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({
        calories: 2350,
        proteinPerKilogram: 2,
        referenceWeight: 82,
        pace: -0.25,
      }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: estimated }),
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    expect(textOf("revise-goal-burn-caption")).toBe("Twój wydatek to ok. 2 630 kcal");

    await tap("revise-goal-pace-50");

    expect(inputValueOf("revise-goal-calories-input")).toBe("2100");

    await tap("revise-goal-calories-more");

    expect(inputValueOf("revise-goal-calories-input")).toBe("2150");

    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));
    expect(goalCalls[0]?.pace).toBeNull();
    expect(goalCalls[0]?.calories).toBe(2150);
  });

  it("preserves picked pace when saving without manual calorie edits", async () => {
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2400, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: estimated }),
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    await tap("revise-goal-pace-50");
    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));
    expect(goalCalls[0]?.pace).toBe(-0.5);
    expect(goalCalls[0]?.calories).toBe(2100);
  });

  it("disables Save and shows validation errors for invalid weight or calories", async () => {
    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2, referenceWeight: 82 }),
      balance: balanceOf({ weightTrendKg: 82, expenditure: belowMinimum }),
    });

    await changeInput("revise-goal-weight", "20");

    expect(screen.getByTestId("revise-goal-weight-error")).toBeTruthy();
    expect(screen.getByTestId("revise-goal-save").getAttribute("aria-disabled")).toBe("true");

    await changeInput("revise-goal-weight", "82");
    expect(screen.queryByTestId("revise-goal-weight-error")).toBeNull();

    await changeInput("revise-goal-calories-input", "800");

    expect(screen.getByTestId("revise-goal-calories-error")).toBeTruthy();
    expect(screen.getByTestId("revise-goal-save").getAttribute("aria-disabled")).toBe("true");

    await changeInput("revise-goal-calories-input", "2250");
    expect(screen.queryByTestId("revise-goal-calories-error")).toBeNull();
    expect(screen.getByTestId("revise-goal-save").getAttribute("aria-disabled")).toBeNull();
  });

  it("preserves a non-standard proteinPerKilogram until user selects a segment", async () => {
    const goalCalls: Array<NutritionGoalChange> = [];

    await openRevise({
      todayGoal: goalOf({ calories: 2200, proteinPerKilogram: 2.1, referenceWeight: 80 }),
      balance: balanceOf({ weightTrendKg: 80, expenditure: belowMinimum }),
      nutrition: {
        setNutritionGoal: (change) =>
          Effect.sync(() => {
            goalCalls.push(change);

            return savedGoalOf(change);
          }),
      },
    });

    expect(textOf("revise-goal-protein-rate")).toBe("2,1 g/kg");
    expect(textOf("revise-goal-target-protein")).toBe("170 g");

    await tap("revise-goal-save");

    await waitFor(() => expect(goalCalls).toHaveLength(1));
    expect(goalCalls[0]?.proteinPerKilogram).toBe(2.1);
  });
});
