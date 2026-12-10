import { Day } from "@body-os/domain/telemetry/day";
import { TemplateExercise } from "@body-os/domain/training/template";
import { describe, expect, it } from "vite-plus/test";

import { plural } from "./labels.ts";
import { canBeSent, isHeavierThanLast, workoutBadges } from "./planned-workouts.ts";
import { bench, plannedWorkoutOf, strengthSessionOf, today } from "./testing/training-in-memory.ts";

const workout = (changes: Partial<Parameters<typeof plannedWorkoutOf>[1]> = {}) =>
  plannedWorkoutOf("00000000-0000-4000-b000-000000000001", {
    title: "Góra A",
    exercises: [],
    ...changes,
  });

const labelsOf = (...args: Parameters<typeof workout>) =>
  workoutBadges(workout(...args)).map(({ label }) => label);

describe("planned workouts", () => {
  it("names the sync status, the outcome and the lighter variant", () => {
    expect(labelsOf({ syncStatus: "synced" })).toStrictEqual(["Na zegarku"]);
    expect(labelsOf({ syncStatus: "pending" })).toStrictEqual(["Do wysłania"]);
    expect(labelsOf({ syncStatus: "dirty" })).toStrictEqual(["Wymaga aktualizacji"]);
    expect(labelsOf({ syncStatus: "failed", adjustedForRecovery: true })).toStrictEqual([
      "Błąd",
      "Wariant lżejszy",
    ]);
    expect(labelsOf({ status: "skipped" })).toStrictEqual(["Pominięty"]);
    expect(labelsOf({ status: "completed" })).toStrictEqual(["Zrobiony"]);
  });

  it("sends only planned workouts that are not over and not on the watch", () => {
    expect(canBeSent(workout(), today)).toBe(true);
    expect(canBeSent(workout({ syncStatus: "synced" }), today)).toBe(false);
    expect(canBeSent(workout({ status: "skipped" }), today)).toBe(false);
    expect(canBeSent(workout({ day: Day.make("2026-12-05") }), today)).toBe(false);
  });

  it("compares a suggested Load with the heaviest working Set of the last session", () => {
    const last = strengthSessionOf("00000000-0000-4000-a000-000000000001", {
      day: today,
      exercises: [
        {
          exerciseId: bench.id,
          sets: [
            { kind: "warmUp", load: 100, reps: 3, rir: null },
            { kind: "working", load: 80, reps: 8, rir: 2 },
          ],
        },
      ],
    });

    const planned = (suggestedLoadKg: number | null) => ({
      ...TemplateExercise.make({
        exerciseId: bench.id,
        targetSets: 3,
        targetRepsMin: 8,
        targetRepsMax: 12,
        targetRir: 2,
      }),
      suggestedLoadKg,
    });

    expect(isHeavierThanLast(planned(82.5), [last])).toBe(true);
    expect(isHeavierThanLast(planned(80), [last])).toBe(false);
    expect(isHeavierThanLast(planned(null), [last])).toBe(false);
    expect(isHeavierThanLast(planned(82.5), [])).toBe(false);
  });

  it("counts in Polish", () => {
    const forms = {
      one: () => "one",
      few: () => "few",
      many: () => "many",
    };

    expect([1, 2, 4, 5, 12, 21, 22, 112].map((count) => plural(count, forms))).toStrictEqual([
      "one",
      "few",
      "few",
      "many",
      "many",
      "many",
      "few",
      "many",
    ]);
  });
});
