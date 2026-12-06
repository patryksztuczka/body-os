import { defineContract, toHttpApiGroup, toToolkit } from "@body-os/capability";
import { Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { HttpAuthentication } from "../identity/authentication.ts";
import { BodyAndLabs } from "./body-and-labs.ts";
import { BodyProfile } from "./body-profile.ts";
import { Circumference } from "./circumference.ts";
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
    "Record Weigh-ins, Circumferences or both for the signed-in User. A Weigh-in has takenAt (an ISO timestamp), weightKg, source (apple-health or manual) and an optional biaReading from the scale (bodyFatPercent, muscleMassKg, waterPercent), which is kept as a side note only. A Circumference has day (YYYY-MM-DD), site (waist, neck, hips, chest, arm or thigh) and centimetres. Logging is idempotent: a Weigh-in with the same takenAt, or a Circumference with the same day and site, replaces the earlier one, so syncing Apple Health again never duplicates a Weigh-in. Returns what was saved.",
  input: Schema.Struct({
    weighIns: Schema.optionalKey(Schema.Array(WeighIn)),
    circumferences: Schema.optionalKey(Schema.Array(Circumference)),
  }),
  output: Schema.Struct({
    weighIns: Schema.Array(WeighIn),
    circumferences: Schema.Array(Circumference),
  }),
  failure: Schema.Never,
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
    "Return the signed-in User's body profile, Weigh-ins with the Weight Trend (an exponentially weighted moving average over about 7 days) and its Weekly Change in kilograms, Circumferences with the latest per site, WHtR and the US Navy body-fat estimate, and every Lab Panel with each result placed against its lab range and its Optimal Range. Weigh-ins and Circumferences start at since (YYYY-MM-DD), 90 days back by default; the trend is still computed from every Weigh-in.",
  input: Schema.Struct({ since: Schema.OptionFromOptionalKey(Day) }),
  output: BodyAndLabs,
  failure: Schema.Never,
  annotations: { readOnly: true, idempotent: true },
  http: { method: "GET", path: "/" },
});

export const BodyContracts = [
  SetBodyProfile,
  LogBodyMeasurement,
  LogLabResults,
  GetBodyAndLabs,
] as const;

export class BodyHttpApi extends toHttpApiGroup("body", BodyContracts)
  .middleware(HttpAuthentication)
  .prefix("/api/body")
  .annotateMerge(OpenApi.annotations({ title: "Body" })) {}

export const BodyToolkit = toToolkit(BodyContracts);
