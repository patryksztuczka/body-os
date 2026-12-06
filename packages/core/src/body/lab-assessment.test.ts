import type { Sex } from "@body-os/domain/body/body-profile";
import { Day } from "@body-os/domain/body/day";
import {
  BiomarkerCode,
  Bounds,
  LabPanel,
  LabPanelId,
  LabResult,
} from "@body-os/domain/body/lab-panel";
import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";

import { normalizeUnit } from "./biomarker-catalog.ts";
import { assessLabPanel, homaIr, positionIn } from "./lab-assessment.ts";

const bounds = (min?: number, max?: number) =>
  new Bounds({ min: Option.fromNullishOr(min), max: Option.fromNullishOr(max) });

const result = (biomarker: string, value: number, unit: string, labRange?: Bounds) =>
  new LabResult({
    biomarker: BiomarkerCode.make(biomarker),
    value,
    unit,
    labRange: Option.fromNullishOr(labRange),
  });

const panelOf = (...results: ReadonlyArray<LabResult>) =>
  new LabPanel({
    id: LabPanelId.make("6a4f3c1e-2b8d-4e5f-9a10-1c2d3e4f5a6b"),
    day: Day.make("2026-11-20"),
    lab: Option.some("Diagnostyka"),
    note: Option.none(),
    pdfObjectKey: Option.none(),
    results,
  });

const assess = (sex: Option.Option<Sex>, ...results: ReadonlyArray<LabResult>) =>
  assessLabPanel(panelOf(...results), sex).results;

describe("positionIn", () => {
  it("places a value below, within or above inclusive bounds", () => {
    assert.deepStrictEqual(positionIn(69, bounds(70, 90)), Option.some("below"));
    assert.deepStrictEqual(positionIn(70, bounds(70, 90)), Option.some("within"));
    assert.deepStrictEqual(positionIn(90, bounds(70, 90)), Option.some("within"));
    assert.deepStrictEqual(positionIn(91, bounds(70, 90)), Option.some("above"));
  });

  it("reads a one-sided range", () => {
    assert.deepStrictEqual(positionIn(120, bounds(undefined, 100)), Option.some("above"));
    assert.deepStrictEqual(positionIn(65, bounds(50)), Option.some("within"));
  });

  it("has no position in a range without bounds", () => {
    assert.isTrue(Option.isNone(positionIn(5, bounds())));
  });
});

describe("assessLabPanel", () => {
  it("judges glucose inside its Lab Range but above its Optimal Range", () => {
    const [glucose] = assess(Option.some("male"), result("glucose", 95, "mg/dL", bounds(70, 99)));

    assert.deepStrictEqual(glucose?.labRangePosition, Option.some("within"));
    assert.deepStrictEqual(glucose?.optimalRangePosition, Option.some("above"));
    assert.isFalse(glucose?.computed);
  });

  it("states the Optimal Range in the unit the lab printed", () => {
    const [glucose] = assess(Option.none(), result("glucose", 4.5, "mmol/L"));
    const optimal = Option.getOrThrow(glucose?.optimalRange ?? Option.none());

    assert.closeTo(Option.getOrThrow(optimal.min), 70 / 18.016, 1e-9);
    assert.closeTo(Option.getOrThrow(optimal.max), 90 / 18.016, 1e-9);
    assert.deepStrictEqual(glucose?.optimalRangePosition, Option.some("within"));
  });

  it("reads a unit however the lab spelled it", () => {
    const [tsh] = assess(Option.none(), result("tsh", 3.1, "µIU/ml"));

    assert.deepStrictEqual(tsh?.optimalRangePosition, Option.some("above"));
  });

  it("has no Optimal Range for a unit it cannot convert", () => {
    const [ferritin] = assess(Option.some("male"), result("ferritin", 80, "furlongs"));

    assert.isTrue(Option.isNone(ferritin?.optimalRange ?? Option.none()));
  });

  it("uses the Optimal Range for the User's sex", () => {
    const ferritin = result("ferritin", 45, "ng/mL");

    assert.deepStrictEqual(
      assess(Option.some("male"), ferritin)[0]?.optimalRangePosition,
      Option.some("below"),
    );
    assert.deepStrictEqual(
      assess(Option.some("female"), ferritin)[0]?.optimalRangePosition,
      Option.some("within"),
    );
    assert.isTrue(Option.isNone(assess(Option.none(), ferritin)[0]?.optimalRange ?? Option.none()));
  });

  it("judges a Biomarker outside the catalog against its Lab Range only", () => {
    const [crp] = assess(Option.some("male"), result("hs-crp", 3.2, "mg/L", bounds(undefined, 5)));

    assert.deepStrictEqual(crp?.labRangePosition, Option.some("within"));
    assert.isTrue(Option.isNone(crp?.optimalRange ?? Option.none()));
  });

  it("computes HOMA-IR from fasting glucose and insulin", () => {
    const results = assess(
      Option.some("male"),
      result("glucose", 90, "mg/dL"),
      result("insulin", 9, "µIU/mL"),
    );

    const homa = results.find((each) => each.biomarker === "homa-ir");

    assert.strictEqual(homa?.value, 2);
    assert.isTrue(homa?.computed);
    assert.deepStrictEqual(homa?.optimalRangePosition, Option.some("above"));
  });

  it("converts glucose in mmol/L before computing HOMA-IR", () => {
    const results = assess(
      Option.none(),
      result("glucose", 5, "mmol/L"),
      result("insulin", 5, "mIU/L"),
    );

    assert.closeTo(
      results.find((each) => each.biomarker === "homa-ir")?.value ?? 0,
      homaIr(90.08, 5),
      1e-9,
    );
  });

  it("keeps a HOMA-IR the lab printed", () => {
    const results = assess(
      Option.none(),
      result("glucose", 90, "mg/dL"),
      result("insulin", 9, "µIU/mL"),
      result("homa-ir", 1.9, ""),
    );

    assert.deepStrictEqual(
      results.filter((each) => each.biomarker === "homa-ir").map((each) => each.computed),
      [false],
    );
  });

  it("does not compute HOMA-IR without insulin", () => {
    const results = assess(Option.none(), result("glucose", 90, "mg/dL"));

    assert.strictEqual(results.length, 1);
  });
});

describe("normalizeUnit", () => {
  it("folds case, spaces, micro signs and superscripts", () => {
    assert.strictEqual(normalizeUnit("µIU/mL"), "uiu/ml");
    assert.strictEqual(normalizeUnit("10³/µl"), "10^3/ul");
    assert.strictEqual(normalizeUnit(" mg / dl "), "mg/dl");
  });
});
