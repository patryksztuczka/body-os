import { Day } from "@body-os/domain/telemetry/day";
import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  bestSetOf,
  chartTicksOf,
  exerciseHistoryOf,
  sessionsOfExercise,
} from "./exercise-history.ts";
import { bench, squat, strengthSessionOf } from "./testing/training-in-memory.ts";

const sessionOn = (id: number, day: string) =>
  strengthSessionOf(`00000000-0000-4000-a000-00000000000${id}`, {
    day: Day.make(day),
    exercises: [{ exerciseId: bench.id, sets: [{ kind: "working", load: 80, reps: 8, rir: 2 }] }],
  });

const first = sessionOn(1, "2026-11-02");

const evening = sessionOn(2, "2026-11-02");

const last = sessionOn(3, "2026-12-07");

const load = {
  recentSessions: [last],
  e1rmProgression: [
    {
      exerciseId: bench.id,
      exerciseName: bench.name,
      points: [
        { strengthSessionId: last.id, day: last.day, e1rm: 108 },
        { strengthSessionId: first.id, day: first.day, e1rm: 100 },
        { strengthSessionId: evening.id, day: evening.day, e1rm: 103 },
      ],
    },
  ],
};

describe("exercise history", () => {
  it("keeps the best point of each day, oldest first, and the change between the ends", () => {
    const history = exerciseHistoryOf(load, bench.id);

    expect(history.points.map(({ e1rm }) => e1rm)).toStrictEqual([103, 108]);
    expect(history.change).toStrictEqual(Option.some(5));
    expect(Option.map(history.best, ({ strengthSessionId }) => strengthSessionId)).toStrictEqual(
      Option.some(last.id),
    );
  });

  it("has nothing to show for an Exercise never done", () => {
    const history = exerciseHistoryOf(load, squat.id);

    expect(history.points).toStrictEqual([]);
    expect(Option.isNone(history.change)).toBe(true);
    expect(chartTicksOf(history.points)).toStrictEqual([]);
    expect(sessionsOfExercise(load, squat.id)).toStrictEqual([]);
  });

  it("lists every Strength Session with the Exercise once, latest first", () => {
    expect(sessionsOfExercise(load, bench.id).map(({ id }) => id)).toStrictEqual([
      last.id,
      first.id,
      evening.id,
    ]);
  });

  it("picks the best working Set and ignores warm-ups", () => {
    const best = bestSetOf([
      { kind: "warmUp", load: 200, reps: 5, rir: null },
      { kind: "working", load: 80, reps: 10, rir: 0 },
      { kind: "working", load: 100, reps: 5, rir: 0 },
    ]);

    expect(Option.map(best, ({ load: kg }) => kg)).toStrictEqual(Option.some(100));
    expect(Option.isNone(bestSetOf([]))).toBe(true);
  });
});
