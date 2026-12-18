import { Schema } from "effect";

import { BodyProfile } from "./body-profile.ts";
import { Circumference } from "./circumference.ts";
import { AssessedLabPanel } from "./lab-panel.ts";
import { WeighIn } from "./weigh-in.ts";

export class WeightTrendPoint extends Schema.Class<
  WeightTrendPoint,
  { readonly brand: unique symbol }
>("WeightTrendPoint")({
  weighIn: WeighIn,
  trendKg: Schema.Finite,
}) {}

export class SupersededWeighIn extends Schema.Class<
  SupersededWeighIn,
  { readonly brand: unique symbol }
>("SupersededWeighIn")({
  weighIn: WeighIn,
  supersededBy: WeighIn,
}) {}

export class WeightSummary extends Schema.Class<WeightSummary, { readonly brand: unique symbol }>(
  "WeightSummary",
)({
  weightTrend: Schema.Array(WeightTrendPoint),
  trendKg: Schema.OptionFromOptionalKey(Schema.Finite),
  weeklyChangeKg: Schema.OptionFromOptionalKey(Schema.Finite),
  supersededWeighIns: Schema.Array(SupersededWeighIn),
}) {}

export class CircumferenceSummary extends Schema.Class<
  CircumferenceSummary,
  { readonly brand: unique symbol }
>("CircumferenceSummary")({
  latest: Schema.Array(Circumference),
  history: Schema.Array(Circumference),
  whtr: Schema.OptionFromOptionalKey(Schema.Finite),
  usNavyEstimatePercent: Schema.OptionFromOptionalKey(Schema.Finite),
}) {}

export class BodyAndLabs extends Schema.Class<BodyAndLabs, { readonly brand: unique symbol }>(
  "BodyAndLabs",
)({
  bodyProfile: Schema.OptionFromOptionalKey(BodyProfile),
  weight: WeightSummary,
  circumferences: CircumferenceSummary,
  labPanels: Schema.Array(AssessedLabPanel),
}) {}
