import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";

import { NutritionGoalStore } from "./nutrition-goal.store.ts";
import type { NutritionGoalRecord } from "./nutrition-goal.store.ts";
import { NutritionGoalsService } from "./nutrition-goals.service.ts";

const alice = UserId.make("user-alice");

const today = Day.make("2026-12-06");

const goal = { calories: 2350, proteinPerKilogram: 2, referenceWeight: 82, pace: -0.25 } as const;

const recorded = (appliesFrom: string): NutritionGoalRecord => ({
  calories: 2450,
  proteinPerKilogram: 1.8,
  referenceWeight: 83,
  pace: null,
  appliesFrom: Day.make(appliesFrom),
  setAt: DateTime.makeUnsafe(`${appliesFrom}T08:00:00.000Z`),
});

const withGoals = (existing: ReadonlyArray<NutritionGoalRecord>) => {
  const saved: Array<NutritionGoalRecord> = [];
  const asked: Array<Day> = [];

  return {
    saved,
    asked,
    layer: NutritionGoalsService.layer.pipe(
      Layer.provide(
        Layer.mock(NutritionGoalStore)({
          listUpTo: (_userId, day) =>
            Effect.sync(() => {
              asked.push(day);

              return existing.filter(({ appliesFrom }) => appliesFrom <= day);
            }),
          save: (_userId, record) =>
            Effect.sync(() => {
              saved.push(record);
            }),
        }),
      ),
    ),
  };
};

const appliesFrom = (scenario: ReturnType<typeof withGoals>, day?: Day) =>
  Effect.gen(function* () {
    const goals = yield* NutritionGoalsService;

    return (yield* goals.set(alice, goal, day)).appliesFrom;
  }).pipe(Effect.provide(scenario.layer));

describe("NutritionGoalsService.set", () => {
  it.effect("applies the Starting Goal from today, with its Derived Targets", () =>
    Effect.gen(function* () {
      const scenario = withGoals([]);
      const goals = yield* NutritionGoalsService.pipe(Effect.provide(scenario.layer));

      const set = yield* goals.set(alice, goal, today);

      assert.strictEqual(set.appliesFrom, today);
      assert.strictEqual(set.pace, -0.25);
      assert.deepStrictEqual(
        [set.targets.protein, set.targets.fat, set.targets.carbohydrates, set.targets.fibre],
        [165, 75, 255, 30],
      );
      assert.deepStrictEqual(scenario.asked, [Day.make("2026-12-07")]);
    }),
  );

  it.effect("applies a new goal from tomorrow, so today keeps the goal it had", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* appliesFrom(withGoals([recorded("2026-11-20")]), today),
        "2026-12-07",
      );
      assert.strictEqual(
        yield* appliesFrom(withGoals([recorded("2026-11-20"), recorded("2026-12-07")]), today),
        "2026-12-07",
      );
    }),
  );

  it.effect("corrects the Starting Goal on the Day it was set", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* appliesFrom(withGoals([recorded("2026-12-06")]), today), today);
    }),
  );

  it.effect("takes today in UTC when the caller does not say", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse("2026-12-06T23:30:00.000Z"));

      assert.strictEqual(yield* appliesFrom(withGoals([recorded("2026-11-20")])), "2026-12-07");
      assert.strictEqual(yield* appliesFrom(withGoals([])), today);
    }),
  );

  it.effect(
    "applies from today when effective is 'today', even with earlier and queued goals, without reading history",
    () =>
      Effect.gen(function* () {
        const scenario = withGoals([recorded("2026-11-20"), recorded("2026-12-07")]);
        const goals = yield* NutritionGoalsService.pipe(Effect.provide(scenario.layer));

        const set = yield* goals.set(alice, { ...goal, effective: "today" }, today);

        assert.strictEqual(set.appliesFrom, today);
        assert.deepStrictEqual(scenario.asked, []);
        assert.deepStrictEqual(
          scenario.saved.map(({ appliesFrom: from }) => from),
          [today],
        );
      }),
  );

  it.effect(
    "applies from tomorrow when effective is 'tomorrow', even with no earlier goal, without reading history",
    () =>
      Effect.gen(function* () {
        const scenario = withGoals([]);
        const goals = yield* NutritionGoalsService.pipe(Effect.provide(scenario.layer));

        const set = yield* goals.set(alice, { ...goal, effective: "tomorrow" }, today);

        assert.strictEqual(set.appliesFrom, "2026-12-07");
        assert.deepStrictEqual(scenario.asked, []);
        assert.deepStrictEqual(
          scenario.saved.map(({ appliesFrom: from }) => from),
          [Day.make("2026-12-07")],
        );
      }),
  );
});
