import { Schema } from "effect";

import { Tag } from "../context/check-in.ts";
import { Day } from "../telemetry/day.ts";
import { BaselineSignal, SignalUnit } from "./diagnostics.ts";

export const TAG_CORRELATION_SIGNALS = [
  "night_stress",
  "hrv",
  "resting_heart_rate",
  "sleep_duration",
] as const satisfies ReadonlyArray<BaselineSignal>;

export const TAG_CORRELATION_DEFAULT_DAYS = 90;

export const TAG_CORRELATION_MAX_DAYS = 366;

export const TagCorrelationStatus = Schema.Literals(["ready", "insufficient_sample"]);

export type TagCorrelationStatus = typeof TagCorrelationStatus.Type;

export class TagCorrelation extends Schema.Class<TagCorrelation, { readonly brand: unique symbol }>(
  "TagCorrelation",
)({
  tag: Tag,
  signal: BaselineSignal,
  label: Schema.NonEmptyString,
  unit: SignalUnit,
  status: TagCorrelationStatus,
  nWith: Schema.Int,
  nWithout: Schema.Int,
  minimumRequired: Schema.Int,
  meanWith: Schema.NullOr(Schema.Finite),
  meanWithout: Schema.NullOr(Schema.Finite),
  delta: Schema.NullOr(Schema.Finite),
  percentDelta: Schema.NullOr(Schema.Finite),
  summary: Schema.NonEmptyString,
}) {}

export class TagCorrelationReport extends Schema.Class<
  TagCorrelationReport,
  { readonly brand: unique symbol }
>("TagCorrelationReport")({
  from: Day,
  to: Day,
  minimumRequired: Schema.Int,
  signals: Schema.Array(BaselineSignal),
  correlations: Schema.Array(TagCorrelation),
}) {}
