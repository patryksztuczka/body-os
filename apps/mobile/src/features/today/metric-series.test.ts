import { Day } from "@body-os/domain/telemetry/day";
import { MetricSeries, MetricSeriesDay } from "@body-os/domain/telemetry/telemetry";
import { describe, expect, it } from "vite-plus/test";

import {
  buildMetricHistory,
  formatNormText,
  lastMeasuredDayInSeries,
  shiftCalendarDay,
  signalUnfavorableDirection,
} from "./metric-series.ts";

const emptySecondary = {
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
};

const emptyCore = {
  hrvAverage: null,
  restingHeartRate: null,
  firstHalfNightHeartRate: null,
  allDayStress: null,
  nightStress: null,
  firstHalfNightStress: null,
  sleepDurationSeconds: null,
  sleepOnsetAt: null,
  wakeAt: null,
  skinTemperatureDeviationCelsius: null,
  respirationRate: null,
  steps: null,
  trainingLoad: null,
};

const hrvDay = (day: Day, hrvAverage: number | null) =>
  new MetricSeriesDay({
    day,
    core: { ...emptyCore, hrvAverage },
    secondary: emptySecondary,
  });

describe("metric-series", () => {
  it("computes rolling 60-day baseline, mean, range and out-of-norm counts", () => {
    const today = Day.make("2026-12-10");
    const days: Array<MetricSeriesDay> = [];

    for (let offset = 70; offset >= 1; offset -= 1) {
      const day = shiftCalendarDay(today, -offset);
      const value = offset === 5 ? null : 37 + ((offset % 3) - 1) * 3;

      days.push(hrvDay(day, value));
    }

    days.push(hrvDay(today, 29));

    const series = new MetricSeries({
      range: { from: shiftCalendarDay(today, -70), to: today },
      days,
    });

    const history = buildMetricHistory(series, "hrv", today, 30);

    expect(history.points).toHaveLength(30);
    expect(history.measuredCount).toBe(29);
    expect(history.min).toBe(29);
    expect(history.max).toBe(40);
    expect(history.latestBand).not.toBeNull();
    expect(history.points.at(-1)?.unfavorable).toBe(true);
    expect(history.points.at(-1)?.standing).toBe("below");
    expect(history.ticks.at(-1)?.label).toBe("dziś");
    expect(history.ticks.at(-1)?.emphasized).toBe(true);
  });

  it("formats scalar, sleep, signed temperature and collecting norms", () => {
    expect(formatNormText("hrv", "ms", { low: 33, high: 41 }, 43, 7)).toBe("norma 33–41");
    expect(formatNormText("sleep_duration", "min", { low: 388, high: 472 }, 40, 7)).toBe(
      "norma 6:28–7:52",
    );
    expect(
      formatNormText("skin_temperature_deviation", "°C", { low: -0.3, high: 0.3 }, 30, 7),
    ).toBe("norma −0,3 do +0,3");
    expect(formatNormText("skin_temperature_deviation", "°C", null, 3, 7)).toBe(
      "norma po 7 nocach, są 3",
    );
  });

  it("assigns unfavorable direction per signal", () => {
    expect(signalUnfavorableDirection("hrv")).toBe("low");
    expect(signalUnfavorableDirection("resting_heart_rate")).toBe("high");
    expect(signalUnfavorableDirection("skin_temperature_deviation")).toBe("both");
  });

  it("finds the latest day before today that has at least one night signal", () => {
    const series = new MetricSeries({
      range: { from: Day.make("2026-12-08"), to: Day.make("2026-12-10") },
      days: [
        hrvDay(Day.make("2026-12-08"), 40),
        hrvDay(Day.make("2026-12-09"), null),
        new MetricSeriesDay({
          day: Day.make("2026-12-10"),
          core: { ...emptyCore, steps: 2500 },
          secondary: emptySecondary,
        }),
      ],
    });

    expect(lastMeasuredDayInSeries(series, Day.make("2026-12-10"))).toBe(Day.make("2026-12-08"));
  });
});
