import type { LoggedSet } from "@body-os/domain/training/set";
import { assert, describe, it } from "@effect/vitest";

import { reduceSetsForRecovery, suggestNextLoadKg } from "./progression.ts";
import type { ProgressionInput } from "./progression.ts";

const working = (load: number, reps: number): LoggedSet => ({
  kind: "working",
  load,
  reps,
  rir: null,
});

const warmUp = (load: number, reps: number): LoggedSet => ({
  kind: "warmUp",
  load,
  reps,
  rir: null,
});

const suggest = (overrides: Partial<ProgressionInput>) =>
  suggestNextLoadKg({
    previousSets: [working(100, 8), working(100, 8)],
    targetRepsMin: 6,
    targetRepsMax: 8,
    equipment: "barbell",
    targetLoadKg: null,
    loadMode: "progression",
    ...overrides,
  });

describe("suggestNextLoadKg", () => {
  it.each([
    ["barbell", 100, 102.5],
    ["machine", 100, 102.5],
    ["other", 100, 102.5],
    [null, 100, 102.5],
    ["dumbbell", 15, 17],
    ["dumbbell", 14, 15.25],
    ["kettlebell", 16, 18],
    ["cable", 10, 11.25],
    ["bodyweight", 0, 0],
    ["bodyweight", 10, 10],
  ] as const)(
    "adds the step of %s once every Set at %s kg tops the range",
    (equipment, load, next) => {
      assert.strictEqual(
        suggest({ equipment, previousSets: [working(load, 8), working(load, 9)] }),
        next,
      );
    },
  );

  it("keeps the top Load while a Set is short of the range or lighter", () => {
    assert.strictEqual(suggest({ previousSets: [working(100, 8), working(100, 7)] }), 100);
    assert.strictEqual(suggest({ previousSets: [working(100, 8), working(95, 10)] }), 100);
  });

  it("ignores Warm-up Sets", () => {
    assert.strictEqual(suggest({ previousSets: [warmUp(60, 5), working(100, 8)] }), 102.5);
    assert.strictEqual(suggest({ previousSets: [warmUp(60, 5)], targetLoadKg: 80 }), 80);
  });

  it("starts from the target Load, and stays on it when the Load is fixed", () => {
    assert.isNull(suggest({ previousSets: [] }));
    assert.strictEqual(suggest({ previousSets: [], targetLoadKg: 60 }), 60);
    assert.strictEqual(suggest({ loadMode: "fixed", targetLoadKg: 60 }), 60);
    assert.isNull(suggest({ loadMode: "fixed" }));
  });

  it("never suggests more than a Set can hold", () => {
    assert.strictEqual(suggest({ previousSets: [working(1000, 8)] }), 1000);
  });
});

describe("reduceSetsForRecovery", () => {
  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 3],
    [5, 4],
    [6, 4],
    [10, 7],
    [20, 14],
  ])("turns %s Working Sets into %s", (sets, eased) => {
    assert.strictEqual(reduceSetsForRecovery(sets), eased);
  });
});
