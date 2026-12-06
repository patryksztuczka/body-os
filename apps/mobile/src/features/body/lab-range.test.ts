import { AssessedLabResult, BiomarkerCode, Bounds } from "@body-os/domain/body/lab-panel";
import type { RangePosition } from "@body-os/domain/body/lab-panel";
import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { labRangeScale, labStanding } from "./lab-range.ts";

const bounds = (min: number | undefined, max: number | undefined) =>
  new Bounds({ min: Option.fromUndefinedOr(min), max: Option.fromUndefinedOr(max) });

const ferritin = (options: {
  readonly value: number;
  readonly lab?: RangePosition;
  readonly optimal?: RangePosition;
}) =>
  new AssessedLabResult({
    biomarker: BiomarkerCode.make("ferritin"),
    value: options.value,
    unit: "ng/ml",
    labRange: Option.some(bounds(30, 400)),
    computed: false,
    optimalRange: Option.some(bounds(50, 150)),
    labRangePosition: Option.fromUndefinedOr(options.lab),
    optimalRangePosition: Option.fromUndefinedOr(options.optimal),
  });

describe("labStanding", () => {
  it.each([
    [{ value: 90, lab: "within", optimal: "within" }, "optimal"],
    [{ value: 40, lab: "within", optimal: "below" }, "watch"],
    [{ value: 20, lab: "below", optimal: "below" }, "alert"],
    [{ value: 90, lab: "within" }, "lab-normal"],
    [{ value: 90 }, "unknown"],
  ] as const)("places %j as %s", (result, standing) => {
    expect(labStanding(ferritin(result))).toBe(standing);
  });
});

describe("labRangeScale", () => {
  it("draws both ranges and the value on one axis with a margin", () => {
    const scale = labRangeScale(ferritin({ value: 90 }), 100);

    expect(scale.lab).toStrictEqual(Option.some({ from: 11.5, to: 88.5 }));
    expect(scale.optimal).toStrictEqual(Option.some({ from: 15.7, to: 36.5 }));
    expect(scale.value).toBe(24);
  });

  it("runs an open-ended range to the edge of the bar", () => {
    const scale = labRangeScale(
      new AssessedLabResult({
        biomarker: BiomarkerCode.make("ldl-cholesterol"),
        value: 120,
        unit: "mg/dl",
        labRange: Option.some(bounds(undefined, 115)),
        computed: false,
        optimalRange: Option.some(bounds(undefined, 100)),
        labRangePosition: Option.some("above"),
        optimalRangePosition: Option.some("above"),
      }),
      100,
    );

    expect(Option.map(scale.lab, ({ from }) => from)).toStrictEqual(Option.some(0));
    expect(Option.map(scale.optimal, ({ from }) => from)).toStrictEqual(Option.some(0));
    expect(scale.value).toBeGreaterThan(Option.getOrThrow(scale.lab).to);
  });
});
