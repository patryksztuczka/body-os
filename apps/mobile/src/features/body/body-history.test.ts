import { CircumferenceSummary, WeightTrendPoint } from "@body-os/domain/body/body-and-labs";
import { Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import { WeighIn } from "@body-os/domain/body/weigh-in";
import { DateTime, Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  buildCircumferenceCardData,
  buildCircumferenceSiteHistory,
  buildWeightChartData,
  pluralOtherSitesLabel,
  pluralSaveSitesLabel,
} from "./body-history.ts";

describe("body-history", () => {
  it("builds weight chart points, stems data and weekly ticks ending at last weighing", () => {
    const data = buildWeightChartData([
      new WeightTrendPoint({
        weighIn: new WeighIn({
          takenAt: DateTime.makeUnsafe("2026-11-28T06:30:00Z"),
          weightKg: 83.1,
          source: "apple-health",
          biaReading: Option.none(),
        }),
        trendKg: 83.1,
      }),
      new WeightTrendPoint({
        weighIn: new WeighIn({
          takenAt: DateTime.makeUnsafe("2026-12-09T06:30:00Z"),
          weightKg: 82.4,
          source: "apple-health",
          biaReading: Option.none(),
        }),
        trendKg: 82.7,
      }),
    ]);

    expect(Option.isSome(data)).toBe(true);

    const value = Option.getOrThrow(data);

    expect(value.points).toHaveLength(2);
    expect(value.lowestKg).toBe(82.4);
    expect(value.highestKg).toBe(83.1);
    expect(value.ticks.at(-1)?.emphasized).toBe(true);
  });

  it("computes site deltas and marks sites measured on older days with their date", () => {
    const summary = new CircumferenceSummary({
      latest: [
        new Circumference({ day: Day.make("2026-12-08"), site: "waist", centimetres: 84.5 }),
        new Circumference({ day: Day.make("2026-11-24"), site: "thigh", centimetres: 57 }),
      ],
      history: [
        new Circumference({ day: Day.make("2026-11-24"), site: "waist", centimetres: 86 }),
        new Circumference({ day: Day.make("2026-11-24"), site: "thigh", centimetres: 57 }),
        new Circumference({ day: Day.make("2026-12-08"), site: "waist", centimetres: 84.5 }),
      ],
      whtr: Option.some(0.46),
      usNavyEstimatePercent: Option.some(15),
    });

    const card = buildCircumferenceCardData(summary);
    const waist = card.sites.find((row) => row.site === "waist");
    const thigh = card.sites.find((row) => row.site === "thigh");

    expect(card.latestDay).toBe("2026-12-08");
    expect(waist?.delta).toBe(-1.5);
    expect(waist?.datedLabel).toBe("Talia");
    expect(thigh?.datedLabel).toBe("Udo, 24 listopada");
  });

  it("builds site history log with total change and sibling counts", () => {
    const history = buildCircumferenceSiteHistory(
      [
        new Circumference({ day: Day.make("2026-06-02"), site: "waist", centimetres: 89 }),
        new Circumference({ day: Day.make("2026-10-27"), site: "waist", centimetres: 86 }),
        new Circumference({ day: Day.make("2026-12-08"), site: "waist", centimetres: 84.5 }),
        new Circumference({ day: Day.make("2026-12-08"), site: "neck", centimetres: 38.5 }),
        new Circumference({ day: Day.make("2026-12-08"), site: "hips", centimetres: 98 }),
      ],
      "waist",
    );

    expect(history.totalChange).toBe(-4.5);
    expect(
      history.entries.map((entry) => [entry.day, entry.delta, entry.otherSitesCount]),
    ).toStrictEqual([
      ["2026-12-08", -1.5, 2],
      ["2026-10-27", -3, 0],
      ["2026-06-02", null, 0],
    ]);
    expect(history.chartTicks.map((tick) => tick.label)).toContain("gru");
  });

  it("formats Polish plurals for save button and sibling counts", () => {
    expect(pluralSaveSitesLabel(0)).toBe("Zapisz pomiar");
    expect(pluralSaveSitesLabel(1)).toBe("Zapisz 1 obwód");
    expect(pluralSaveSitesLabel(3)).toBe("Zapisz 3 obwody");
    expect(pluralSaveSitesLabel(5)).toBe("Zapisz 5 obwodów");

    expect(pluralOtherSitesLabel("waist", 0)).toBe("tylko talia");
    expect(pluralOtherSitesLabel("waist", 1)).toBe("i 1 inny obwód");
    expect(pluralOtherSitesLabel("waist", 4)).toBe("i 4 inne obwody");
    expect(pluralOtherSitesLabel("waist", 5)).toBe("i 5 innych obwodów");
  });
});
