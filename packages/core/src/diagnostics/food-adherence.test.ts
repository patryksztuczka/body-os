import {
  AdherenceNote,
  Experiment,
  ExperimentAdherence,
  ExperimentId,
  Hypothesis,
  Intervention,
} from "@body-os/domain/diagnostics/experiment";
import type { FoodIntervention } from "@body-os/domain/diagnostics/experiment";
import { UserId } from "@body-os/domain/identity/user";
import { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { Intake } from "@body-os/domain/nutrition/intake";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime } from "effect";

import { shiftDay } from "./day-math.ts";
import { adherenceOf } from "./food-adherence.ts";

const startDay = Day.make("2026-11-01");

const createdAt = DateTime.makeUnsafe("2026-10-31T20:00:00.000Z");

const computedAt = DateTime.makeUnsafe("2026-11-08T07:00:00.000Z");

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const experiment = (foodIntervention: FoodIntervention | null) =>
  new Experiment({
    id: ExperimentId.make("66666666-6666-4666-8666-666666666666"),
    intervention: Intervention.make("kolacja 3 h przed snem"),
    hypothesis: Hypothesis.make("HRV wzrośnie"),
    startDay,
    endDay: Day.make("2026-11-07"),
    targetSignals: ["hrv"],
    foodIntervention,
    status: "active",
    notes: null,
    createdAt,
    updatedAt: createdAt,
  });

const goal = new NutritionGoal({
  calories: 2350,
  proteinPerKilogram: 2,
  referenceWeight: 82,
  pace: -0.25,
  appliesFrom: Day.make("2026-10-01"),
  setAt: DateTime.makeUnsafe("2026-10-01T08:00:00.000Z"),
  targets: derivedTargets({ calories: 2350, proteinPerKilogram: 2, referenceWeight: 82 }),
});

const foodDay = (
  day: Day,
  options: { readonly lastMeal?: string; readonly protein?: number; readonly full?: boolean },
) =>
  new FoodDaySummary({
    day,
    intake: new Intake({
      calories: 2300,
      protein: options.protein ?? 160,
      carbohydrates: 250,
      fat: 70,
      fibre: 25,
    }),
    full: options.full ?? true,
    goal,
    lastEatenAt: DateTime.makeZonedUnsafe(`${day}T${options.lastMeal ?? "18:30"}:00+01:00`, {
      timeZone: WARSAW_WINTER,
    }),
  });

const night = (day: Day, onset: string) =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("33333333-3333-4333-8333-333333333333"),
    userId: UserId.make("user-alice"),
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: {
      hrvAverage: null,
      hrvSamples: [],
      restingHeartRate: null,
      firstHalfNightHeartRate: null,
      allDayStress: null,
      nightStress: null,
      firstHalfNightStress: null,
      sleepDurationSeconds: null,
      sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T${onset}:00.000Z`),
      wakeAt: null,
      skinTemperatureDeviationCelsius: null,
      respirationRate: null,
      steps: null,
      trainingLoad: null,
    },
    secondaryMetrics: {
      deepSleepSeconds: null,
      lightSleepSeconds: null,
      remSleepSeconds: null,
      awakeSleepSeconds: null,
      bodyBatteryHigh: null,
      bodyBatteryLow: null,
      bodyBatteryCharged: null,
      bodyBatteryDrained: null,
      sleepScore: null,
      activeKilocalories: null,
      moderateIntensityMinutes: null,
      vigorousIntensityMinutes: null,
      highStressSeconds: null,
      sleepAwakeCount: null,
    },
  });

const logged = (day: Day, adhered: boolean) =>
  new ExperimentAdherence({
    experimentId: experiment(null).id,
    day,
    adhered,
    note: AdherenceNote.make("Wpisane ręcznie"),
    createdAt,
    updatedAt: createdAt,
  });

const summaryOf = (
  adherence: ReadonlyArray<ExperimentAdherence>,
): ReadonlyArray<readonly [string, boolean, string | null, string]> =>
  adherence.map(({ day, adhered, note, source }) => [day, adhered, note, source]);

describe("Food Adherence", () => {
  it("keeps the Meal Cutoff when the last Food Entry came at least 3 h before the next Night's onset", () => {
    const second = shiftDay(startDay, 1);
    const third = shiftDay(startDay, 2);

    const adherence = adherenceOf({
      experiment: experiment("meal_cutoff"),
      logged: [],
      foodDays: [
        foodDay(startDay, { lastMeal: "19:00" }),
        foodDay(second, { lastMeal: "21:30" }),
        foodDay(third, { lastMeal: "20:00" }),
      ],
      telemetry: [night(second, "22:10"), night(shiftDay(second, 1), "22:10")],
      computedAt,
    });

    assert.deepStrictEqual(summaryOf(adherence), [
      [startDay, true, "Ostatni posiłek o 19:00, 4 h 10 min przed snem.", "computed"],
      [second, false, "Ostatni posiłek o 21:30, 1 h 40 min przed snem.", "computed"],
    ]);
    assert.strictEqual(
      DateTime.formatIso(adherence[0]?.updatedAt ?? createdAt),
      "2026-11-08T07:00:00.000Z",
    );
  });

  it("keeps the protein target on Full Days whose protein reaches the goal's target", () => {
    const adherence = adherenceOf({
      experiment: experiment("protein_target"),
      logged: [],
      foodDays: [
        foodDay(startDay, { protein: 166.4 }),
        foodDay(shiftDay(startDay, 1), { protein: 141.6 }),
        foodDay(shiftDay(startDay, 2), { protein: 170, full: false }),
      ],
      telemetry: [],
      computedAt,
    });

    assert.deepStrictEqual(summaryOf(adherence), [
      [startDay, true, "Białko 166 g przy celu 165 g.", "computed"],
      [shiftDay(startDay, 1), false, "Białko 142 g przy celu 165 g.", "computed"],
    ]);
  });

  it("falls back to the logged Adherence on Days the food log cannot decide", () => {
    const loggedSecond = logged(shiftDay(startDay, 1), true);

    const adherence = adherenceOf({
      experiment: experiment("protein_target"),
      logged: [logged(startDay, true), loggedSecond],
      foodDays: [foodDay(startDay, { protein: 120 })],
      telemetry: [],
      computedAt,
    });

    assert.deepStrictEqual(summaryOf(adherence), [
      [startDay, false, "Białko 120 g przy celu 165 g.", "computed"],
      [shiftDay(startDay, 1), true, "Wpisane ręcznie", "logged"],
    ]);
  });

  it("returns the logged Adherence as it is for an Experiment without a Food Intervention", () => {
    const loggedDays = [logged(startDay, false)];

    assert.strictEqual(
      adherenceOf({
        experiment: experiment(null),
        logged: loggedDays,
        foodDays: [foodDay(startDay, { protein: 200 })],
        telemetry: [],
        computedAt,
      }),
      loggedDays,
    );
  });
});
