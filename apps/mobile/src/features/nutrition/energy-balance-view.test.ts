import { EnergyBalanceDay } from "@body-os/domain/diagnostics/energy-balance";
import { Day } from "@body-os/domain/telemetry/day";
import { describe, expect, it } from "vite-plus/test";

import { intakeChartGeometry, proteinGrams, stepCalories } from "./energy-balance-view.ts";

const dayOf = (date: number, calories: number, full: boolean) =>
  new EnergyBalanceDay({
    day: Day.make(`2026-12-${String(date).padStart(2, "0")}`),
    calories,
    full,
    goalCalories: null,
  });

const size = { width: 279, height: 120 };

describe("intakeChartGeometry", () => {
  const days = [
    dayOf(1, 0, false),
    dayOf(2, 0, false),
    dayOf(3, 2400, true),
    dayOf(4, 900, false),
    dayOf(5, 2800, true),
  ];

  it("leaves the Days before the first logged one as placeholders and outlines the incomplete ones", () => {
    const { bars } = intakeChartGeometry(days, { expenditure: null, goal: null }, size);

    expect(bars.map((bar) => bar.kind)).toStrictEqual([
      "before",
      "before",
      "full",
      "partial",
      "full",
    ]);
    expect(bars.map((bar) => bar.x)).toStrictEqual([0, 67.5, 135, 202.5, 270]);
  });

  it("draws a Full Day taller the more was eaten and keeps every bar inside the chart", () => {
    const { bars } = intakeChartGeometry(days, { expenditure: 2630, goal: 2350 }, size);
    const [, , smaller, , larger] = bars;

    expect(larger?.height).toBeGreaterThan(smaller?.height ?? Infinity);
    expect(Math.max(...bars.map((bar) => bar.height))).toBeLessThanOrEqual(size.height);
  });

  it("puts the goal line below the expenditure line when the goal is lower", () => {
    const { expenditureY, goalY } = intakeChartGeometry(
      days,
      { expenditure: 2630, goal: 2350 },
      size,
    );

    expect(goalY).toBeGreaterThan(expenditureY ?? Infinity);
  });

  it("draws no line it has no number for", () => {
    const geometry = intakeChartGeometry(days, { expenditure: null, goal: null }, size);

    expect([geometry.expenditureY, geometry.goalY]).toStrictEqual([null, null]);
  });
});

describe("stepCalories", () => {
  it("moves in steps of 50 kcal from the nearest step", () => {
    expect(stepCalories(2400, 1)).toBe(2450);
    expect(stepCalories(2410, -1)).toBe(2350);
    expect(stepCalories(2437, 0)).toBe(2450);
  });

  it("stays between 1000 and 6000 kcal", () => {
    expect(stepCalories(1000, -1)).toBe(1000);
    expect(stepCalories(6000, 1)).toBe(6000);
  });
});

describe("proteinGrams", () => {
  it("is the protein per kilogram times the Reference Weight, to 5 g", () => {
    expect(proteinGrams(2400, 2, 82)).toBe(165);
    expect(proteinGrams(2400, 1.6, 82)).toBe(130);
  });
});
