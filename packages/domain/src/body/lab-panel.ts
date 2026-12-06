import { Schema } from "effect";

import { Day } from "./day.ts";

export const KNOWN_BIOMARKERS = [
  "hemoglobin",
  "hematocrit",
  "erythrocytes",
  "leukocytes",
  "platelets",
  "mcv",
  "mch",
  "mchc",
  "rdw-cv",
  "neutrophils",
  "lymphocytes",
  "monocytes",
  "eosinophils",
  "basophils",
  "glucose",
  "insulin",
  "homa-ir",
  "hba1c",
  "total-cholesterol",
  "ldl-cholesterol",
  "hdl-cholesterol",
  "triglycerides",
  "apob",
  "ferritin",
  "vitamin-d",
  "tsh",
  "ft3",
  "ft4",
  "testosterone",
] as const;

export type KnownBiomarker = (typeof KNOWN_BIOMARKERS)[number];

export const BiomarkerCode = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  Schema.isMaxLength(64),
).pipe(Schema.brand("BiomarkerCode"));

export type BiomarkerCode = typeof BiomarkerCode.Type;

export const LabUnit = Schema.Trimmed.check(Schema.isMaxLength(32));

export class Bounds extends Schema.Class<Bounds, { readonly brand: unique symbol }>("Bounds")({
  min: Schema.OptionFromOptionalKey(Schema.Finite),
  max: Schema.OptionFromOptionalKey(Schema.Finite),
}) {}

export const RangePosition = Schema.Literals(["below", "within", "above"]);

export type RangePosition = typeof RangePosition.Type;

export const LabPanelId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("LabPanelId"));

export type LabPanelId = typeof LabPanelId.Type;

export const LabName = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(120));

export const LabPanelNote = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(2000));

export const PdfObjectKey = Schema.Trimmed.check(Schema.isNonEmpty(), Schema.isMaxLength(512));

export class LabResult extends Schema.Class<LabResult, { readonly brand: unique symbol }>(
  "LabResult",
)({
  biomarker: BiomarkerCode,
  value: Schema.Finite,
  unit: LabUnit,
  labRange: Schema.OptionFromOptionalKey(Bounds),
}) {}

const labPanelFields = {
  day: Day,
  lab: Schema.OptionFromOptionalKey(LabName),
  note: Schema.OptionFromOptionalKey(LabPanelNote),
  pdfObjectKey: Schema.OptionFromOptionalKey(PdfObjectKey),
};

export const NewLabPanel = Schema.Struct({
  ...labPanelFields,
  results: Schema.NonEmptyArray(LabResult),
});

export type NewLabPanel = typeof NewLabPanel.Type;

export class LabPanel extends Schema.Class<LabPanel, { readonly brand: unique symbol }>("LabPanel")(
  {
    id: LabPanelId,
    ...labPanelFields,
    results: Schema.Array(LabResult),
  },
) {}

export class AssessedLabResult extends Schema.Class<
  AssessedLabResult,
  { readonly brand: unique symbol }
>("AssessedLabResult")({
  ...LabResult.fields,
  computed: Schema.Boolean,
  optimalRange: Schema.OptionFromOptionalKey(Bounds),
  labRangePosition: Schema.OptionFromOptionalKey(RangePosition),
  optimalRangePosition: Schema.OptionFromOptionalKey(RangePosition),
}) {}

export class AssessedLabPanel extends Schema.Class<
  AssessedLabPanel,
  { readonly brand: unique symbol }
>("AssessedLabPanel")({
  id: LabPanelId,
  ...labPanelFields,
  results: Schema.Array(AssessedLabResult),
}) {}
