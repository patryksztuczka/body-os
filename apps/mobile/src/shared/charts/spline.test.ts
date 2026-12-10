import { describe, expect, it } from "vite-plus/test";

import {
  areaUnderPath,
  isUnfavorable,
  monotoneCubicPath,
  niceGridTicks,
  rollingBandPath,
  splitSeriesByBand,
} from "./spline.ts";

describe("spline chart geometry", () => {
  it("builds a smooth monotone cubic path without overshooting extrema", () => {
    const path = monotoneCubicPath([
      { x: 0, y: 10 },
      { x: 10, y: 30 },
      { x: 20, y: 10 },
    ]);

    expect(path).toMatch(/^M 0 10 C /);
    expect(path).toContain("20 10");
  });

  it("applies amber only in the unfavorable direction", () => {
    const band = { low: 33, high: 41 };

    expect(isUnfavorable(31, band, "low")).toBe(true);
    expect(isUnfavorable(44, band, "low")).toBe(false);
    expect(isUnfavorable(67, { low: 60, high: 66 }, "high")).toBe(true);
    expect(isUnfavorable(58, { low: 60, high: 66 }, "high")).toBe(false);
    expect(isUnfavorable(-0.4, { low: -0.3, high: 0.3 }, "both")).toBe(true);
    expect(isUnfavorable(0.1, { low: -0.3, high: 0.3 }, "both")).toBe(false);
  });

  it("splits measured runs at band crossings and emits bridges across missing nights", () => {
    const band = { low: 33, high: 41 };
    const yOfValue = (v: number) => 100 - v;
    const valueOfY = (y: number) => 100 - y;

    const result = splitSeriesByBand(
      [
        { x: 0, value: 38, band },
        { x: 10, value: 30, band },
        { x: 20, value: null, band },
        { x: 30, value: 36, band },
        { x: 40, value: 40, band },
      ],
      yOfValue,
      valueOfY,
      "low",
    );

    expect(result.paths.some((segment) => segment.tone === "accent")).toBe(true);
    expect(result.paths.some((segment) => segment.tone === "amber")).toBe(true);
    expect(result.bridges).toStrictEqual([
      { from: { x: 10, y: 70 }, to: { x: 30, y: 64 }, dimmed: false },
    ]);
  });

  it("dims segments and bridges right of scrubX", () => {
    const band = { low: 33, high: 41 };
    const yOfValue = (v: number) => 100 - v;
    const valueOfY = (y: number) => 100 - y;

    const result = splitSeriesByBand(
      [
        { x: 0, value: 36, band },
        { x: 10, value: 37, band },
        { x: 20, value: null, band },
        { x: 30, value: 38, band },
        { x: 40, value: 35, band },
      ],
      yOfValue,
      valueOfY,
      "low",
      10,
    );

    expect(result.paths.some((segment) => !segment.dimmed)).toBe(true);
    expect(result.paths.some((segment) => segment.dimmed)).toBe(true);
    expect(result.bridges[0]?.dimmed).toBe(true);
  });

  it("closes rolling norm band and area paths cleanly", () => {
    const band = rollingBandPath(
      [
        { x: 36, topY: 50, bottomY: 90 },
        { x: 296, topY: 55, bottomY: 95 },
      ],
      0,
      370,
    );

    const area = areaUnderPath(
      [
        { x: 0, y: 40 },
        { x: 100, y: 60 },
      ],
      140,
    );

    expect(band.startsWith("M 0 50")).toBe(true);
    expect(band.endsWith("Z")).toBe(true);
    expect(area.endsWith("L 100 140 L 0 140 Z")).toBe(true);
  });

  it("picks nice grid ticks spanning min and max", () => {
    expect(niceGridTicks(82.4, 83.8, 3)).toStrictEqual([82, 83, 84]);
    expect(niceGridTicks(84.5, 89.2, 4)).toStrictEqual([84, 86, 88, 90]);
  });
});
