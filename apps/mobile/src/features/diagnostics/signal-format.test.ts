import { describe, expect, it } from "vite-plus/test";

import {
  formatDeviation,
  formatPercentChange,
  formatSignalChange,
  formatSignalValue,
} from "./signal-format.ts";

describe("formatSignalValue", () => {
  it("writes sleep in hours and minutes", () => {
    expect(formatSignalValue("sleep_duration", 432.4, "min")).toBe("7 h 12 min");
    expect(formatSignalValue("sleep_duration", 45, "min")).toBe("45 min");
  });

  it("writes the sleep midpoint as a clock time, past midnight too", () => {
    expect(formatSignalValue("sleep_midpoint", 195, "min")).toBe("03:15");
    expect(formatSignalValue("sleep_midpoint", -30, "min")).toBe("23:30");
  });

  it("writes each unit in Polish with a decimal comma", () => {
    expect(formatSignalValue("resting_heart_rate", 52.4, "bpm")).toBe("52 bpm");
    expect(formatSignalValue("night_stress", 24, "pts")).toBe("24 pkt");
    expect(formatSignalValue("respiration_rate", 14.25, "brpm")).toBe("14,3 odd./min");
    expect(formatSignalValue("skin_temperature_deviation", -0.3, "°C")).toBe("−0,3 °C");
  });

  it("writes the training and body composition units", () => {
    expect(formatSignalValue("recovery_drop_streak", 3, "days")).toBe("3 d");
    expect(formatSignalValue("e1rm", 102.46, "kg")).toBe("102,5 kg");
    expect(formatSignalValue("weight_weekly_change", -0.456, "kg/week")).toBe("−0,46 kg/tydz.");
    expect(formatSignalValue("waist_circumference", 84, "cm")).toBe("84,0 cm");
    expect(formatSignalValue("rir", 2, "rir")).toBe("RIR 2,0");
    expect(formatSignalValue("perceived_exertion", 8, "rpe")).toBe("RPE 8");
    expect(formatSignalValue("neat_drop_percent", 12.34, "%")).toBe("12,3%");
  });
});

describe("formatSignalChange", () => {
  it("signs a change and keeps a lost hour of sleep readable", () => {
    expect(formatSignalChange(-65, "min")).toBe("−1 h 5 min");
    expect(formatSignalChange(12, "min")).toBe("+12 min");
    expect(formatSignalChange(4, "bpm")).toBe("+4 bpm");
    expect(formatSignalChange(0, "bpm")).toBe("0 bpm");
  });
});

describe("formatPercentChange and formatDeviation", () => {
  it("sign the number with a real minus", () => {
    expect(formatPercentChange(-13.2)).toBe("−13");
    expect(formatPercentChange(7)).toBe("+7");
    expect(formatDeviation(1.24)).toBe("+1,2");
    expect(formatDeviation(-2)).toBe("−2,0");
  });
});
