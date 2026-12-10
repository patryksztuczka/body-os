import {
  EnglishExerciseName,
  Exercise,
  ExerciseName,
  GarminCategory,
  GarminExerciseName,
} from "@body-os/domain/training/exercise";
import { Duration } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  clockText,
  durationText,
  exerciseCaption,
  plannedLoadText,
  setCountText,
  setsSummary,
  setText,
  watchNameText,
} from "./labels.ts";
import { customPress, garminBench } from "./testing/training-in-memory.ts";

const set = (load: string, reps: string, warmUp = false) => ({ load, reps, warmUp });

describe("clockText", () => {
  it.each([
    [0, "00:00"],
    [75, "01:15"],
    [3599, "59:59"],
    [3661, "01:01:01"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(clockText(seconds)).toBe(text);
  });
});

describe("durationText", () => {
  it("leaves the hours out of a short session", () => {
    expect(durationText(Duration.minutes(48))).toBe("48 min");
    expect(durationText(Duration.minutes(72))).toBe("1 h 12 min");
  });
});

describe("setCountText", () => {
  it.each([
    [1, "1 seria"],
    [3, "3 serie"],
    [5, "5 serii"],
    [12, "12 serii"],
    [22, "22 serie"],
  ])("counts %i as %s", (count, text) => {
    expect(setCountText(count)).toBe(text);
  });
});

describe("setsSummary", () => {
  it("names a shared Load once and leaves the Warm-up Sets out", () => {
    expect(setsSummary([set("40", "10", true), set("80", "8"), set("80", "7")])).toBe(
      "2 serie · 80 kg × 8, 7",
    );
  });

  it("writes each Load when they differ and a dash for an empty field", () => {
    expect(setsSummary([set("80", "8"), set("82,5", "")])).toBe("2 serie · 80 × 8, 82,5 × –");
  });

  it("counts the Warm-up Sets when there is nothing else", () => {
    expect(setsSummary([set("40", "10", true)])).toBe("1 seria · 40 kg × 10");
  });
});

describe("setText", () => {
  it("marks a Warm-up Set with R and shows the RIR of a logged Set", () => {
    expect(
      [
        { kind: "warmUp" as const, load: 50, reps: 8, rir: null },
        { kind: "working" as const, load: 82.5, reps: 9, rir: 1.5 },
      ].map(setText),
    ).toStrictEqual(["R 50 × 8", "82,5 × 9 @ 1,5"]);
  });
});

describe("watchNameText", () => {
  const nameOf = (category: string, name: string | null) => ({
    garminCategory: GarminCategory.make(category),
    garminExerciseName: name === null ? null : GarminExerciseName.make(name),
  });

  const ownBench = new Exercise(
    Object.assign({}, customPress, nameOf("BENCH_PRESS", "DUMBBELL_BENCH_PRESS")),
  );

  it.each([
    ["BENCH_PRESS", "DUMBBELL_BENCH_PRESS", garminBench.name],
    ["SQUAT", "BARBELL_BACK_SQUAT", "Barbell Back Squat"],
    ["PULL_UP", null, "Pull Up"],
  ])("reads %s / %s as %s", (category, name, text) => {
    expect(watchNameText(nameOf(category, name), [ownBench, garminBench])).toBe(text);
  });
});

describe("plannedLoadText", () => {
  it.each([
    [82.5, false, "82,5\u00A0kg"],
    [0, false, "0\u00A0kg"],
    [0, true, "Masa ciała"],
    [10, true, "+10\u00A0kg"],
  ])("writes %d kg, bodyweight %s, as %s", (load, bodyweight, text) => {
    expect(plannedLoadText(load, bodyweight)).toBe(text);
  });
});

describe("exerciseCaption", () => {
  it("leaves out an English name equal to the Polish one", () => {
    const named = (name: string, englishName: string) =>
      new Exercise(
        Object.assign({}, garminBench, {
          name: ExerciseName.make(name),
          englishName: EnglishExerciseName.make(englishName),
        }),
      );

    expect(exerciseCaption(named("Hip Thrust", "hip thrust"))).toBe("Klatka · Hantle");
    expect(exerciseCaption(named("Wyciskanie", "Press"))).toBe("Press · Klatka · Hantle");
  });
});
