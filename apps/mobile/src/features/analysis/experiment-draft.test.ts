import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import { Day } from "@body-os/domain/telemetry/day";
import { Result } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { emptyDraft, endDayOf, newExperimentFrom, toggleSignal } from "./experiment-draft.ts";

const sunday = Day.make("2026-12-06");

describe("endDayOf", () => {
  it("counts the first Day in, across a month boundary", () => {
    expect(endDayOf(sunday, 7)).toBe("2026-12-12");
    expect(endDayOf(Day.make("2026-11-25"), 14)).toBe("2026-12-08");
  });
});

describe("toggleSignal", () => {
  it("adds and removes a Signal and stops at six", () => {
    const picked: ReadonlyArray<BaselineSignal> = [
      "hrv",
      "steps",
      "night_stress",
      "sleep_duration",
      "respiration_rate",
      "training_load",
    ];

    const six = picked.reduce(toggleSignal, emptyDraft);

    expect(six.signals).toHaveLength(6);
    expect(toggleSignal(six, "resting_heart_rate").signals).toHaveLength(6);
    expect(toggleSignal(six, "hrv").signals).not.toContain("hrv");
  });
});

describe("newExperimentFrom", () => {
  const filled = {
    intervention: "  bez ekranów po 22:00 ",
    hypothesis: "Niższy stres nocny",
    days: 14,
    signals: ["night_stress" as const],
  };

  it("trims the text and plans the Period from today", () => {
    const result = newExperimentFrom(filled, sunday);

    expect(Result.isSuccess(result)).toBe(true);
    expect(Result.getOrUndefined(result)).toStrictEqual({
      intervention: "bez ekranów po 22:00",
      hypothesis: "Niższy stres nocny",
      startDay: "2026-12-06",
      endDay: "2026-12-19",
      targetSignals: ["night_stress"],
    });
  });

  it.each([
    [{ ...filled, intervention: "   " }, "intervention"],
    [{ ...filled, intervention: "x".repeat(121) }, "intervention"],
    [{ ...filled, hypothesis: "" }, "hypothesis"],
    [{ ...filled, signals: [] }, "signals"],
  ] as const)("names the first field it refuses", (draft, problem) => {
    expect(Result.getOrUndefined(Result.flip(newExperimentFrom(draft, sunday)))).toBe(problem);
  });
});
