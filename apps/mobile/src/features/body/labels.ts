import type { BodySite } from "@body-os/domain/body/circumference";
import { KNOWN_BIOMARKERS } from "@body-os/domain/body/lab-panel";
import type { KnownBiomarker } from "@body-os/domain/body/lab-panel";
import { Schema } from "effect";

import { m } from "../../paraglide/messages.js";
import type { LabStanding } from "./lab-range.ts";

export const BODY_SITES: ReadonlyArray<BodySite> = [
  "waist",
  "neck",
  "hips",
  "chest",
  "arm",
  "thigh",
];

export const bodySiteLabel: Readonly<Record<BodySite, () => string>> = {
  waist: m.body_site_waist,
  neck: m.body_site_neck,
  hips: m.body_site_hips,
  chest: m.body_site_chest,
  arm: m.body_site_arm,
  thigh: m.body_site_thigh,
};

const biomarkerLabels: Readonly<Record<KnownBiomarker, () => string>> = {
  hemoglobin: m.biomarker_hemoglobin,
  hematocrit: m.biomarker_hematocrit,
  erythrocytes: m.biomarker_erythrocytes,
  leukocytes: m.biomarker_leukocytes,
  platelets: m.biomarker_platelets,
  mcv: m.biomarker_mcv,
  mch: m.biomarker_mch,
  mchc: m.biomarker_mchc,
  "rdw-cv": m.biomarker_rdw_cv,
  neutrophils: m.biomarker_neutrophils,
  lymphocytes: m.biomarker_lymphocytes,
  monocytes: m.biomarker_monocytes,
  eosinophils: m.biomarker_eosinophils,
  basophils: m.biomarker_basophils,
  glucose: m.biomarker_glucose,
  insulin: m.biomarker_insulin,
  "homa-ir": m.biomarker_homa_ir,
  hba1c: m.biomarker_hba1c,
  "total-cholesterol": m.biomarker_total_cholesterol,
  "ldl-cholesterol": m.biomarker_ldl_cholesterol,
  "hdl-cholesterol": m.biomarker_hdl_cholesterol,
  triglycerides: m.biomarker_triglycerides,
  apob: m.biomarker_apob,
  ferritin: m.biomarker_ferritin,
  "vitamin-d": m.biomarker_vitamin_d,
  tsh: m.biomarker_tsh,
  ft3: m.biomarker_ft3,
  ft4: m.biomarker_ft4,
  testosterone: m.biomarker_testosterone,
};

const isKnownBiomarker = Schema.is(Schema.Literals(KNOWN_BIOMARKERS));

export const biomarkerLabel = (code: string): string =>
  isKnownBiomarker(code) ? biomarkerLabels[code]() : code;

export const labStandingLabel: Readonly<Record<LabStanding, () => string>> = {
  optimal: m.body_lab_standing_optimal,
  watch: m.body_lab_standing_watch,
  alert: m.body_lab_standing_alert,
  "lab-normal": m.body_lab_standing_lab_normal,
  unknown: m.body_lab_standing_unknown,
};
