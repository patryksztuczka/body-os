import { Duration } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { clockText, durationText, setCountText, setsSummary } from "./labels.ts";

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
