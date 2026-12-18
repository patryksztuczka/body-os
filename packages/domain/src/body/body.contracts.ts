import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { BodyAndLabs } from "./body-and-labs.ts";
import { BodyProfile } from "./body-profile.ts";
import {
  AppleHealthWeighInTimeFixedError,
  WeighInCoveredByAppleHealthError,
} from "./body.errors.ts";
import { BodySite, Centimetres, Circumference } from "./circumference.ts";
import { Day } from "./day.ts";
import { AssessedLabPanel, KNOWN_BIOMARKERS, NewLabPanel } from "./lab-panel.ts";
import { WeighIn } from "./weigh-in.ts";

export const SetBodyProfile = defineContract("setBodyProfile", {
  title: "Set the body profile",
  description:
    "Save the signed-in User's height in centimetres (heightCm, 100 to 250) and sex (male or female). WHtR and the US Navy body-fat estimate need them. Setting it again replaces the previous values.",
  input: Schema.Struct(BodyProfile.fields),
  output: BodyProfile,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/profile" },
});

export const LogBodyMeasurement = defineContract("logBodyMeasurement", {
  title: "Log body measurements",
  description:
    "Record Weigh-ins, Circumferences or both for the signed-in User. A Weigh-in has takenAt (an ISO timestamp), weightKg, source (apple-health or manual) and an optional biaReading from the scale (bodyFatPercent, muscleMassKg, waterPercent), which is kept as a side note only. A Circumference has day (YYYY-MM-DD), site (waist, neck, hips, chest, arm or thigh) and centimetres. Logging is idempotent: a Weigh-in with exactly the same takenAt, or a Circumference with the same day and site, replaces the earlier one, so syncing Apple Health again never duplicates a Weigh-in. Apple Health owns a weighing: a manual Weigh-in within 2 hours (either way) of an Apple Health Weigh-in, already stored or in the same request, fails with WeighInCoveredByAppleHealthError, which carries that Apple Health Weigh-in, and nothing in the request is saved. To fix the scale's value, correct that Apple Health Weigh-in with updateWeighIn instead: the same takenAt, source apple-health and the new weightKg. Returns what was saved.",
  input: Schema.Struct({
    weighIns: Schema.optionalKey(Schema.Array(WeighIn)),
    circumferences: Schema.optionalKey(Schema.Array(Circumference)),
  }),
  output: Schema.Struct({
    weighIns: Schema.Array(WeighIn),
    circumferences: Schema.Array(Circumference),
  }),
  failure: WeighInCoveredByAppleHealthError,
  annotations: { idempotent: true },
  http: { method: "POST", path: "/measurements" },
});

export const LogLabResults = defineContract("logLabResults", {
  title: "Log blood test results",
  description: `Record one Lab Panel: the results of one blood draw on one day (YYYY-MM-DD), with the optional lab name, a note and the storage key of the original PDF. Each result names a biomarker code, its value, the unit printed by the lab and the lab's own range (labRange with min, max or both). Use these codes where they fit: ${KNOWN_BIOMARKERS.join(", ")}; for anything else make a lower-case, hyphenated code such as hs-crp. Logging the same day again adds to that Lab Panel and replaces a biomarker logged before. HOMA-IR is computed when glucose and insulin are present and it was not logged. Returns the Lab Panel with every result placed against its lab range and its Optimal Range.`,
  input: NewLabPanel,
  output: AssessedLabPanel,
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "POST", path: "/lab-panels" },
});

export const GetBodyAndLabs = defineContract("getBodyAndLabs", {
  title: "Get body measurements and blood tests",
  description:
    "Return the signed-in User's body profile, Weigh-ins with the Weight Trend (an exponentially weighted moving average over about 7 days) and its Weekly Change in kilograms, Circumferences with the latest per site, WHtR and the US Navy body-fat estimate, and every Lab Panel with each result placed against its lab range and its Optimal Range. Weigh-ins and Circumferences start at since (YYYY-MM-DD), 90 days back by default; the trend is still computed from every Weigh-in. A manual Weigh-in within 2 hours of an Apple Health Weigh-in is a Superseded Weigh-in: weightTrend, the Weight Trend and the Weekly Change leave it out, and supersededWeighIns lists it with the Apple Health Weigh-in (supersededBy) that counts instead.",
  input: Schema.Struct({ since: Schema.OptionFromOptionalKey(Day) }),
  output: BodyAndLabs,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/" },
});

export const ReplaceCircumferencesForDay = defineContract("replaceCircumferencesForDay", {
  title: "Replace circumferences for a day",
  description:
    "Replace the signed-in User's Circumferences recorded on day (YYYY-MM-DD) with the given list. Sites omitted from circumferences are removed from that day. Pass targetDay to move the measurement to another day; any existing Circumferences on day are deleted and the new ones are saved on targetDay. Idempotent. Returns what was saved.",
  input: Schema.Struct({
    day: Day,
    targetDay: Schema.OptionFromOptionalKey(Day),
    circumferences: Schema.Array(Schema.Struct({ site: BodySite, centimetres: Centimetres })),
  }),
  output: Schema.Array(Circumference),
  failure: Schema.Never,
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/circumferences/:day" },
});

export const DeleteCircumference = defineContract("deleteCircumference", {
  title: "Delete circumferences",
  description:
    "Delete Circumferences for the signed-in User on day (YYYY-MM-DD). Pass site (waist, neck, hips, chest, arm or thigh) to remove only one Body Site; omit site to remove every Circumference recorded on that day. Idempotent.",
  input: Schema.Struct({
    day: Day,
    site: Schema.OptionFromOptionalKey(BodySite),
  }),
  output: Schema.Void,
  failure: Schema.Never,
  annotations: { destructive: true, idempotent: true },
  http: { method: "DELETE", path: "/circumferences/:day" },
});

export const UpdateWeighIn = defineContract("updateWeighIn", {
  title: "Update a weigh-in",
  description:
    "Update an existing Weigh-in for the signed-in User identified by originalTakenAt (ISO timestamp), replacing it with weighIn. If takenAt changed, the entry at originalTakenAt is removed and the updated Weigh-in is saved at the new takenAt in one transaction. The time of an Apple Health Weigh-in is fixed: only its weightKg can be corrected, by sending the same takenAt and source apple-health. The correction survives later Apple Health syncs; any other change to an Apple Health Weigh-in fails with AppleHealthWeighInTimeFixedError. A manual Weigh-in saved within 2 hours (either way) of an Apple Health Weigh-in fails with WeighInCoveredByAppleHealthError, which carries that Apple Health Weigh-in: correct that one instead. Idempotent. Returns the saved Weigh-in.",
  input: Schema.Struct({
    originalTakenAt: Schema.DateTimeUtcFromString,
    weighIn: WeighIn,
  }),
  output: WeighIn,
  failure: Schema.Union([WeighInCoveredByAppleHealthError, AppleHealthWeighInTimeFixedError]),
  annotations: { idempotent: true },
  http: { method: "PUT", path: "/weigh-ins" },
});

export const DeleteWeighIn = defineContract("deleteWeighIn", {
  title: "Delete a weigh-in",
  description:
    "Delete the signed-in User's Weigh-in recorded at takenAt (ISO timestamp). Idempotent.",
  input: Schema.Struct({
    takenAt: Schema.DateTimeUtcFromString,
  }),
  output: Schema.Void,
  failure: Schema.Never,
  annotations: { destructive: true, idempotent: true },
  http: { method: "DELETE", path: "/weigh-ins" },
});

export const BodyContracts = [
  SetBodyProfile,
  LogBodyMeasurement,
  LogLabResults,
  GetBodyAndLabs,
  ReplaceCircumferencesForDay,
  DeleteCircumference,
  UpdateWeighIn,
  DeleteWeighIn,
] as const;

export class BodyHttpApi extends toHttpApiGroup("body", BodyContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/body")
  .annotateMerge(OpenApi.annotations({ title: "Body" })) {}

export const BodyToolkit = toToolkit(BodyContracts);
