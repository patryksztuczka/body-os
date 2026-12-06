import type { Sex } from "@body-os/domain/body/body-profile";
import type { KnownBiomarker } from "@body-os/domain/body/lab-panel";
import { Option } from "effect";

export interface Range {
  readonly min?: number;
  readonly max?: number;
}

interface BiomarkerDefinition {
  readonly units: Readonly<Record<string, number>>;
  readonly optimalRange?: Range | { readonly male: Range; readonly female: Range };
}

const COUNT_PER_MICROLITRE = {
  "10^3/ul": 1,
  "tys/ul": 1,
  "10^9/l": 1,
  "g/l": 1,
};

const CHOLESTEROL_UNITS = { "mg/dl": 1, "mmol/l": 38.67 };

const MICRO_IU_PER_ML = { "uiu/ml": 1, "miu/l": 1, "mu/l": 1, "uu/ml": 1 };

export const BIOMARKER_CATALOG: Readonly<Record<KnownBiomarker, BiomarkerDefinition>> = {
  hemoglobin: {
    units: { "g/dl": 1, "g/l": 0.1, "mmol/l": 1.611 },
    optimalRange: { male: { min: 14, max: 16.5 }, female: { min: 13, max: 15 } },
  },
  hematocrit: {
    units: { "%": 1, "l/l": 100 },
    optimalRange: { male: { min: 42, max: 49 }, female: { min: 38, max: 44 } },
  },
  erythrocytes: {
    units: { "10^6/ul": 1, "mln/ul": 1, "10^12/l": 1, "t/l": 1 },
    optimalRange: { male: { min: 4.5, max: 5.5 }, female: { min: 4, max: 5 } },
  },
  leukocytes: { units: COUNT_PER_MICROLITRE, optimalRange: { min: 4, max: 7 } },
  platelets: { units: COUNT_PER_MICROLITRE, optimalRange: { min: 150, max: 350 } },
  mcv: { units: { fl: 1 }, optimalRange: { min: 85, max: 95 } },
  mch: { units: { pg: 1 }, optimalRange: { min: 28, max: 32 } },
  mchc: { units: { "g/dl": 1, "g/l": 0.1 }, optimalRange: { min: 32, max: 35 } },
  "rdw-cv": { units: { "%": 1 }, optimalRange: { max: 13 } },
  neutrophils: { units: COUNT_PER_MICROLITRE },
  lymphocytes: { units: COUNT_PER_MICROLITRE },
  monocytes: { units: COUNT_PER_MICROLITRE },
  eosinophils: { units: COUNT_PER_MICROLITRE },
  basophils: { units: COUNT_PER_MICROLITRE },
  glucose: { units: { "mg/dl": 1, "mmol/l": 18.016 }, optimalRange: { min: 70, max: 90 } },
  insulin: { units: { ...MICRO_IU_PER_ML, "pmol/l": 1 / 6 }, optimalRange: { min: 2, max: 6 } },
  "homa-ir": { units: { "": 1, "-": 1 }, optimalRange: { max: 1 } },
  hba1c: { units: { "%": 1 }, optimalRange: { max: 5.4 } },
  "total-cholesterol": { units: CHOLESTEROL_UNITS, optimalRange: { max: 200 } },
  "ldl-cholesterol": { units: CHOLESTEROL_UNITS, optimalRange: { max: 100 } },
  "hdl-cholesterol": {
    units: CHOLESTEROL_UNITS,
    optimalRange: { male: { min: 50 }, female: { min: 60 } },
  },
  triglycerides: { units: { "mg/dl": 1, "mmol/l": 88.57 }, optimalRange: { max: 100 } },
  apob: { units: { "mg/dl": 1, "g/l": 100 }, optimalRange: { max: 80 } },
  ferritin: {
    units: { "ng/ml": 1, "ug/l": 1 },
    optimalRange: { male: { min: 50, max: 150 }, female: { min: 40, max: 120 } },
  },
  "vitamin-d": { units: { "ng/ml": 1, "nmol/l": 0.4006 }, optimalRange: { min: 40, max: 60 } },
  tsh: { units: MICRO_IU_PER_ML, optimalRange: { min: 0.5, max: 2.5 } },
  ft3: { units: { "pg/ml": 1, "pmol/l": 0.651 }, optimalRange: { min: 3, max: 4 } },
  ft4: { units: { "ng/dl": 1, "pmol/l": 0.0777 }, optimalRange: { min: 1.1, max: 1.6 } },
  testosterone: {
    units: { "ng/dl": 1, "ng/ml": 100, "nmol/l": 28.84 },
    optimalRange: { male: { min: 500, max: 900 }, female: { min: 15, max: 70 } },
  },
};

export const normalizeUnit = (unit: string): string =>
  unit
    .toLowerCase()
    .replaceAll(/\s+/g, "")
    .replaceAll(/[µμ]/g, "u")
    .replaceAll("¹²", "^12")
    .replaceAll("³", "^3")
    .replaceAll("⁶", "^6")
    .replaceAll("⁹", "^9");

const isKnownBiomarker = (biomarker: string): biomarker is KnownBiomarker =>
  Object.hasOwn(BIOMARKER_CATALOG, biomarker);

export const definitionOf = (biomarker: string): Option.Option<BiomarkerDefinition> =>
  isKnownBiomarker(biomarker) ? Option.some(BIOMARKER_CATALOG[biomarker]) : Option.none();

export const factorToCatalogUnit = (biomarker: string, unit: string): Option.Option<number> =>
  Option.flatMap(definitionOf(biomarker), (definition) =>
    Option.fromNullishOr(definition.units[normalizeUnit(unit)]),
  );

export const optimalRangeOf = (biomarker: string, sex: Option.Option<Sex>): Option.Option<Range> =>
  Option.flatMap(definitionOf(biomarker), ({ optimalRange }) => {
    if (optimalRange === undefined) {
      return Option.none();
    }

    if ("male" in optimalRange) {
      return Option.map(sex, (known) => optimalRange[known]);
    }

    return Option.some(optimalRange);
  });
