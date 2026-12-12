import { WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { CheckIn, Tag } from "@body-os/domain/context/check-in";
import { DIAGNOSTIC_RULE_IDS } from "@body-os/domain/diagnostics/diagnostics";
import { UserId } from "@body-os/domain/identity/user";
import { FoodDaySummary } from "@body-os/domain/nutrition/food-day";
import { Intake } from "@body-os/domain/nutrition/intake";
import { derivedTargets, NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { DailyTelemetry, DailyTelemetryId, Day } from "@body-os/domain/telemetry/telemetry";
import type { DailyCoreMetrics } from "@body-os/domain/telemetry/telemetry";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Option } from "effect";

import { enumeratePeriod, shiftDay } from "./day-math.ts";
import { assembleEnergyBalance, estimatedExpenditureOf } from "./energy-balance.ts";
import { evaluateLowProteinRule, evaluatePaceDriftRule } from "./nutrition-rules.ts";
import type { DiagnosticsNutritionInput } from "./nutrition-rules.ts";
import { evaluateDailyDiagnostics } from "./rules.ts";

const user = UserId.make("user-alice");

const targetDay = Day.make("2026-12-06");

const yesterday = shiftDay(targetDay, -1);

const computedAt = DateTime.makeUnsafe("2026-12-06T07:00:00.000Z");

const WARSAW_WINTER = DateTime.zoneMakeOffset(60 * 60 * 1000);

const eatenAt = (day: Day, time: string) =>
  DateTime.makeZonedUnsafe(`${day}T${time}:00+01:00`, { timeZone: WARSAW_WINTER });

const goal = (pace: Pace | null, appliesFrom = "2026-10-01", calories = 2350) =>
  new NutritionGoal({
    calories,
    proteinPerKilogram: 2,
    referenceWeight: 82,
    pace,
    appliesFrom: Day.make(appliesFrom),
    setAt: DateTime.makeUnsafe(`${appliesFrom}T08:00:00.000Z`),
    targets: derivedTargets({ calories, proteinPerKilogram: 2, referenceWeight: 82 }),
  });

const foodDay = (
  day: Day,
  options: {
    readonly protein?: number;
    readonly calories?: number;
    readonly full?: boolean;
    readonly goal?: NutritionGoal | null;
    readonly lastMeal?: string | null;
  } = {},
) =>
  new FoodDaySummary({
    day,
    intake: new Intake({
      calories: options.calories ?? 2300,
      protein: options.protein ?? 160,
      carbohydrates: 250,
      fat: 70,
      fibre: 25,
    }),
    full: options.full ?? true,
    goal: options.goal === undefined ? goal(-0.25) : options.goal,
    lastEatenAt: options.lastMeal === null ? null : eatenAt(day, options.lastMeal ?? "18:30"),
  });

const night = (day: Day, overrides: Partial<DailyCoreMetrics> = {}): DailyTelemetry =>
  new DailyTelemetry({
    id: DailyTelemetryId.make("33333333-3333-4333-8333-333333333333"),
    userId: user,
    day,
    sourceProvider: "garmin",
    syncedAt: computedAt,
    payloadHash: null,
    coreMetrics: {
      hrvAverage: 66,
      hrvSamples: [],
      restingHeartRate: 50,
      firstHalfNightHeartRate: 53,
      allDayStress: 24,
      nightStress: 14,
      firstHalfNightStress: 16,
      sleepDurationSeconds: 27000,
      sleepOnsetAt: DateTime.makeUnsafe(`${shiftDay(day, -1)}T22:10:00.000Z`),
      wakeAt: DateTime.makeUnsafe(`${day}T05:40:00.000Z`),
      skinTemperatureDeviationCelsius: 0,
      respirationRate: 14,
      steps: 9000,
      trainingLoad: 50,
      ...overrides,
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

const steadyNights = (count: number): Array<DailyTelemetry> =>
  Array.from({ length: count }, (_, index) => {
    const offset = count - index;
    const jitter = offset % 2 === 0 ? 1 : -1;

    return night(shiftDay(targetDay, -offset), {
      hrvAverage: 66 + jitter * 2,
      sleepDurationSeconds: 27000 + jitter * 300,
      nightStress: 14 + jitter,
      firstHalfNightStress: 16 + jitter,
      restingHeartRate: 50 + jitter * 0.5,
      firstHalfNightHeartRate: 53 + jitter * 0.5,
    });
  });

const point = (day: Day, trendKg: number) =>
  new WeightTrendPoint({
    weighIn: new WeighIn({
      takenAt: DateTime.makeUnsafe(`${day}T06:30:00.000Z`),
      weightKg: trendKg,
      source: "apple-health",
      biaReading: Option.none(),
    }),
    trendKg,
  });

const linearTrend = (from: Day, startKg: number, weeklyKg: number, everyDays: number) =>
  enumeratePeriod({ from, to: targetDay })
    .filter((_, index) => index % everyDays === 0)
    .map((day, index) => point(day, startKg + (weeklyKg * index * everyDays) / 7));

const diagnose = (input: {
  readonly telemetry: ReadonlyArray<DailyTelemetry>;
  readonly nutrition: DiagnosticsNutritionInput;
  readonly tags?: ReadonlyArray<string>;
}) =>
  evaluateDailyDiagnostics({
    userId: user,
    day: targetDay,
    telemetryHistory: input.telemetry,
    activities: [],
    checkIns:
      input.tags === undefined
        ? []
        : [
            new CheckIn({
              day: yesterday,
              tags: input.tags.map((tag) => Tag.make(tag)),
              energy: null,
              soreness: null,
              note: null,
              createdAt: computedAt,
              updatedAt: computedAt,
            }),
          ],
    nutrition: input.nutrition,
    computedAt,
  });

const findingOf = (result: ReturnType<typeof diagnose>, ruleId: string) =>
  result.assessment.findings.find((finding) => finding.ruleId === ruleId);

describe("Well-being Pillar: late meal before sleep", () => {
  it("fires when the last Food Entry came under 3 h before Sleep Onset and HRV fell below the Baseline", () => {
    const result = diagnose({
      telemetry: [...steadyNights(14), night(targetDay, { hrvAverage: 50 })],
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "21:30" })] },
    });

    const finding = findingOf(result, DIAGNOSTIC_RULE_IDS.lateMeal);

    assert.isDefined(finding);
    assert.strictEqual(finding.pillar, "well_being");
    assert.strictEqual(finding.severity, "watch");
    assert.strictEqual(
      finding.verdict,
      "Ostatni posiłek wczoraj o 21:30 był 1 h 40 min przed zaśnięciem, a HRV tej nocy było poniżej Twojej normy.",
    );
    assert.strictEqual(
      finding.recommendation,
      "Dziś skończ jeść do 20:10, 3 h przed Twoją zwykłą porą zaśnięcia.",
    );
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "meal_to_sleep_gap")?.value,
      100,
    );
    assert.isDefined(finding.evidence.find((item) => item.signal === "hrv"));
  });

  it("raises an alert when both Sleep and HRV fell below the Baseline", () => {
    const result = diagnose({
      telemetry: [
        ...steadyNights(14),
        night(targetDay, { hrvAverage: 50, sleepDurationSeconds: 21000 }),
      ],
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "22:40" })] },
    });

    const finding = findingOf(result, DIAGNOSTIC_RULE_IDS.lateMeal);

    assert.strictEqual(finding?.severity, "alert");
    assert.include(finding?.verdict ?? "", "30 min przed zaśnięciem, a HRV i sen tej nocy były");
  });

  it("stays quiet for a meal 3 h before sleep, for a good night, and for a Day without Food Entries", () => {
    const telemetry = [...steadyNights(14), night(targetDay, { hrvAverage: 50 })];

    const onTime = diagnose({
      telemetry,
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "20:10" })] },
    });

    const goodNight = diagnose({
      telemetry: [...steadyNights(14), night(targetDay)],
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "21:30" })] },
    });

    const noEntries = diagnose({
      telemetry,
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: null })] },
    });

    assert.isUndefined(findingOf(onTime, DIAGNOSTIC_RULE_IDS.lateMeal));
    assert.isUndefined(findingOf(goodNight, DIAGNOSTIC_RULE_IDS.lateMeal));
    assert.isUndefined(findingOf(noEntries, DIAGNOSTIC_RULE_IDS.lateMeal));
  });

  it("lets Food Entries answer for the 'późna kolacja' Tag in the nocturnal recovery rule", () => {
    const blockedNight = night(targetDay, {
      nightStress: 28,
      firstHalfNightHeartRate: 61,
      restingHeartRate: 54,
    });

    const telemetry = [...steadyNights(14), blockedNight];
    const tags = ["późna kolacja", "alkohol"];

    const lateByEntries = diagnose({
      telemetry,
      tags,
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "21:30" })] },
    });

    const earlyByEntries = diagnose({
      telemetry,
      tags,
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: "18:00" })] },
    });

    const withoutEntries = diagnose({
      telemetry,
      tags,
      nutrition: { foodDays: [foodDay(yesterday, { lastMeal: null })] },
    });

    const late = findingOf(lateByEntries, DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage);
    const early = findingOf(earlyByEntries, DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage);
    const tagged = findingOf(withoutEntries, DIAGNOSTIC_RULE_IDS.nocturnalRecoveryBlockage);

    assert.deepStrictEqual<ReadonlyArray<string>>(late?.relatedTags ?? [], ["alkohol"]);
    assert.include(late?.verdict ?? "", "alkohol, posiłek o 21:30, 1 h 40 min przed snem");
    assert.deepStrictEqual<ReadonlyArray<string>>(early?.relatedTags ?? [], ["alkohol"]);
    assert.notInclude(early?.verdict ?? "", "posiłek");
    assert.deepStrictEqual<ReadonlyArray<string>>(tagged?.relatedTags ?? [], [
      "późna kolacja",
      "alkohol",
    ]);
  });
});

describe("Body Composition Pillar: protein below the Protein Target", () => {
  const lastSevenFullDays = (lowDays: number) =>
    Array.from({ length: 7 }, (_, index) =>
      foodDay(shiftDay(targetDay, -index), { protein: index < lowDays ? 140 : 160 }),
    );

  it("fires a watch when protein stays below 90% of the target on 5 of the last 7 Full Days", () => {
    const finding = evaluateLowProteinRule(targetDay, { foodDays: lastSevenFullDays(5) });

    assert.isNotNull(finding);
    assert.strictEqual(finding.ruleId, DIAGNOSTIC_RULE_IDS.bodyCompositionLowProtein);
    assert.strictEqual(finding.pillar, "body_composition");
    assert.strictEqual(finding.severity, "watch");
    assert.strictEqual(
      finding.verdict,
      "Białko było poniżej 90% celu w 5 z 7 ostatnich pełnych dni: średnio 146 g wobec celu 165 g (88%).",
    );
    assert.strictEqual(
      finding.evidence.find((item) => item.signal === "low_protein_days")?.value,
      5,
    );
  });

  it("stays quiet on 4 low days, and counts only Full Days with a Nutrition Goal", () => {
    const openDays = Array.from({ length: 7 }, (_, index) =>
      foodDay(shiftDay(targetDay, -index), { protein: 100, full: false }),
    );

    const withoutGoal = Array.from({ length: 7 }, (_, index) =>
      foodDay(shiftDay(targetDay, -index), { protein: 100, goal: null }),
    );

    assert.isNull(evaluateLowProteinRule(targetDay, { foodDays: lastSevenFullDays(4) }));
    assert.isNull(evaluateLowProteinRule(targetDay, { foodDays: openDays }));
    assert.isNull(evaluateLowProteinRule(targetDay, { foodDays: withoutGoal }));
  });

  it("reaches the Period Diagnosis through the daily rules", () => {
    const result = diagnose({ telemetry: [], nutrition: { foodDays: lastSevenFullDays(6) } });

    assert.isDefined(findingOf(result, DIAGNOSTIC_RULE_IDS.bodyCompositionLowProtein));
  });
});

describe("Body Composition Pillar: Weight Trend drifting from the chosen Pace", () => {
  const window = enumeratePeriod({ from: shiftDay(targetDay, -27), to: targetDay });

  const daysAt = (nutritionGoal: NutritionGoal, calories = 2100) =>
    window.map((day) => foodDay(day, { goal: nutritionGoal, calories }));

  it("proposes new Calories from the Pace when the Weight Trend misses it by more than half for 3 weeks", () => {
    const cutting = goal(-0.5, "2026-10-01", 2100);
    const weightTrend = linearTrend(Day.make("2026-11-08"), 82, -0.1, 4);

    const finding = evaluatePaceDriftRule(
      targetDay,
      { foodDays: daysAt(cutting) },
      weightTrend,
      null,
    );

    assert.isNotNull(finding);
    assert.strictEqual(finding.ruleId, DIAGNOSTIC_RULE_IDS.bodyCompositionPaceDrift);
    assert.strictEqual(finding.severity, "watch");
    assert.strictEqual(
      finding.verdict,
      "Od 3 tygodni trend wagi zmienia się o -0,10 kg/tyg, a wybrane tempo to -0,50 kg/tyg.",
    );
    assert.strictEqual(
      finding.recommendation,
      "Ustaw cel 1 650 kcal dziennie zamiast 2 100 kcal, żeby wrócić do wybranego tempa.",
    );
  });

  it("takes the Goal Proposal for the Pace from the Energy Balance once Energy Expenditure is known", () => {
    const cutting = goal(-0.5, "2026-10-01", 2100);
    const foodDays = daysAt(cutting);
    const weightTrend = linearTrend(Day.make("2026-11-01"), 82, -0.1, 3);
    const energy = assembleEnergyBalance({ to: targetDay, foodDays, weightTrend });

    assert.isNotNull(estimatedExpenditureOf(energy));

    const proposal = estimatedExpenditureOf(energy)?.goalProposals.find(
      (entry) => entry.pace === -0.5,
    );

    const finding = evaluatePaceDriftRule(targetDay, { foodDays }, weightTrend, energy);

    assert.include(finding?.verdict ?? "", "Twój wydatek to około 2 210 kcal.");
    assert.strictEqual(proposal?.calories, 1650);
    assert.include(finding?.recommendation ?? "", "Ustaw cel 1 650 kcal dziennie");
  });

  it("holds maintenance to a quarter-kilogram band and stays quiet inside it", () => {
    const maintaining = goal(0, "2026-10-01", 2600);

    const drifting = evaluatePaceDriftRule(
      targetDay,
      { foodDays: daysAt(maintaining, 2600) },
      linearTrend(Day.make("2026-11-08"), 80, 0.2, 4),
      null,
    );

    const steady = evaluatePaceDriftRule(
      targetDay,
      { foodDays: daysAt(maintaining, 2600) },
      linearTrend(Day.make("2026-11-08"), 80, 0.1, 4),
      null,
    );

    assert.include(drifting?.recommendation ?? "", "Ustaw cel 2 400 kcal dziennie");
    assert.isNull(steady);
  });

  it("needs 3 weeks under the same Pace and Weigh-ins that span them", () => {
    const weightTrend = linearTrend(Day.make("2026-11-08"), 82, -0.1, 4);
    const startingGoal = daysAt(goal(null));

    const recentlyChanged = window.map((day) =>
      foodDay(day, { goal: day < Day.make("2026-11-25") ? goal(-0.25) : goal(-0.5) }),
    );

    const shortTrend = linearTrend(Day.make("2026-11-25"), 82, -0.1, 2);

    assert.isNull(evaluatePaceDriftRule(targetDay, { foodDays: startingGoal }, weightTrend, null));
    assert.isNull(
      evaluatePaceDriftRule(targetDay, { foodDays: recentlyChanged }, weightTrend, null),
    );
    assert.isNull(
      evaluatePaceDriftRule(targetDay, { foodDays: daysAt(goal(-0.5)) }, shortTrend, null),
    );
  });
});
