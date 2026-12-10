import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { bench, garminBench, row, squat } from "./testing/training-in-memory.ts";
import {
  addExercises,
  changeLoad,
  changeTarget,
  movePlan,
  plansOf,
  removePlan,
  targetsOf,
  watchPreviewOf,
} from "./workout-plan.ts";

const idsOf = (plans: ReturnType<typeof addExercises>) =>
  plans.map(({ target }) => target.exerciseId);

const keyOf = (plans: ReturnType<typeof addExercises>, index: number) => plans[index]?.key ?? -1;

describe("workout plan", () => {
  it("moves an Exercise up and down and stays put at the ends", () => {
    const plans = addExercises([], [bench, squat, row]);

    expect(idsOf(movePlan(plans, keyOf(plans, 2), -1))).toStrictEqual([bench.id, row.id, squat.id]);
    expect(idsOf(movePlan(plans, keyOf(plans, 0), 1))).toStrictEqual([squat.id, bench.id, row.id]);
    expect(movePlan(plans, keyOf(plans, 0), -1)).toBe(plans);
    expect(movePlan(plans, keyOf(plans, 2), 1)).toBe(plans);
  });

  it("gives an Exercise added after a removal its own key", () => {
    const plans = addExercises([], [bench, squat]);
    const next = addExercises(removePlan(plans, keyOf(plans, 0)), [row, row]);

    expect(new Set(next.map(({ key }) => key)).size).toBe(3);
  });

  it("keeps the rep range in order whichever end changes", () => {
    const plans = addExercises([], [bench]);
    const key = keyOf(plans, 0);

    expect(changeTarget(plans, key, { targetRepsMin: 14 })[0]?.target).toMatchObject({
      targetRepsMin: 14,
      targetRepsMax: 14,
    });
    expect(changeTarget(plans, key, { targetRepsMax: 5 })[0]?.target).toMatchObject({
      targetRepsMin: 5,
      targetRepsMax: 5,
    });
  });

  it("reads a Load with a comma and refuses one that is not a Load", () => {
    const plans = addExercises([], [bench]);
    const key = keyOf(plans, 0);
    const loaded = Option.getOrThrow(targetsOf(changeLoad(plans, key, "82,5")));

    expect(loaded[0]?.targetLoadKg).toBe(82.5);
    expect(plansOf(loaded, [bench])[0]?.load).toBe("82,5");
    expect(Option.isNone(targetsOf(changeLoad(plans, key, "dużo")))).toBe(true);
    expect(Option.isNone(targetsOf([]))).toBe(true);
  });

  it("counts watch steps and names what the watch cannot show", () => {
    const short = watchPreviewOf(addExercises([], [garminBench, squat]));

    expect(short.tooLong).toBe(false);
    expect(short.notOnWatch.map(({ target }) => target.exerciseId)).toStrictEqual([squat.id]);

    const long = watchPreviewOf(
      addExercises(
        [],
        Array.from({ length: 30 }, () => garminBench),
      ),
    );

    expect(long.steps).toBeGreaterThan(50);
    expect(long.tooLong).toBe(true);
  });
});
