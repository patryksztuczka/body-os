import type { Sex } from "@body-os/domain/body/body-profile";
import {
  AssessedLabPanel,
  AssessedLabResult,
  BiomarkerCode,
  Bounds,
  LabResult,
} from "@body-os/domain/body/lab-panel";
import type { LabPanel, RangePosition } from "@body-os/domain/body/lab-panel";
import { Option } from "effect";

import { factorToCatalogUnit, optimalRangeOf } from "./biomarker-catalog.ts";

const HOMA_IR = BiomarkerCode.make("homa-ir");

const HOMA_IR_DIVISOR_MG_DL = 405;

export const homaIr = (glucoseMgDl: number, insulinMicroIuMl: number): number =>
  (glucoseMgDl * insulinMicroIuMl) / HOMA_IR_DIVISOR_MG_DL;

export const positionIn = (value: number, bounds: Bounds): Option.Option<RangePosition> => {
  if (Option.isNone(bounds.min) && Option.isNone(bounds.max)) {
    return Option.none();
  }

  if (Option.exists(bounds.min, (min) => value < min)) {
    return Option.some("below");
  }

  if (Option.exists(bounds.max, (max) => value > max)) {
    return Option.some("above");
  }

  return Option.some("within");
};

const optimalBoundsOf = (result: LabResult, sex: Option.Option<Sex>): Option.Option<Bounds> =>
  Option.flatMap(factorToCatalogUnit(result.biomarker, result.unit), (factor) =>
    Option.map(
      optimalRangeOf(result.biomarker, sex),
      (range) =>
        new Bounds({
          min: Option.map(Option.fromNullishOr(range.min), (min) => min / factor),
          max: Option.map(Option.fromNullishOr(range.max), (max) => max / factor),
        }),
    ),
  );

const assessResult = (
  result: LabResult,
  sex: Option.Option<Sex>,
  computed: boolean,
): AssessedLabResult => {
  const optimalRange = optimalBoundsOf(result, sex);

  return new AssessedLabResult({
    biomarker: result.biomarker,
    value: result.value,
    unit: result.unit,
    labRange: result.labRange,
    computed,
    optimalRange,
    labRangePosition: Option.flatMap(result.labRange, (bounds) => positionIn(result.value, bounds)),
    optimalRangePosition: Option.flatMap(optimalRange, (bounds) =>
      positionIn(result.value, bounds),
    ),
  });
};

const inCatalogUnit = (
  results: ReadonlyArray<LabResult>,
  biomarker: string,
): Option.Option<number> =>
  Option.flatMap(
    Option.fromNullishOr(results.find((result) => result.biomarker === biomarker)),
    (result) =>
      Option.map(factorToCatalogUnit(biomarker, result.unit), (factor) => result.value * factor),
  );

export const computedHomaIr = (results: ReadonlyArray<LabResult>): Option.Option<LabResult> =>
  results.some((result) => result.biomarker === HOMA_IR)
    ? Option.none()
    : Option.zipWith(
        inCatalogUnit(results, "glucose"),
        inCatalogUnit(results, "insulin"),
        (glucose, insulin) =>
          new LabResult({
            biomarker: HOMA_IR,
            value: homaIr(glucose, insulin),
            unit: "",
            labRange: Option.none(),
          }),
      );

export const assessLabPanel = (panel: LabPanel, sex: Option.Option<Sex>): AssessedLabPanel =>
  new AssessedLabPanel({
    id: panel.id,
    day: panel.day,
    lab: panel.lab,
    note: panel.note,
    pdfObjectKey: panel.pdfObjectKey,
    results: [
      ...panel.results.map((result) => assessResult(result, sex, false)),
      ...Option.toArray(computedHomaIr(panel.results)).map((result) =>
        assessResult(result, sex, true),
      ),
    ],
  });
