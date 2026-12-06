import { Schema } from "effect";

export const WeighInSource = Schema.Literals(["apple-health", "manual"]);

export type WeighInSource = typeof WeighInSource.Type;

export const WeightKg = Schema.Finite.check(Schema.isBetween({ minimum: 20, maximum: 400 }));

const Percent = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 }));

export class BiaReading extends Schema.Class<BiaReading, { readonly brand: unique symbol }>(
  "BiaReading",
)({
  bodyFatPercent: Schema.OptionFromOptionalKey(Percent),
  muscleMassKg: Schema.OptionFromOptionalKey(
    Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 300 })),
  ),
  waterPercent: Schema.OptionFromOptionalKey(Percent),
}) {}

export class WeighIn extends Schema.Class<WeighIn, { readonly brand: unique symbol }>("WeighIn")({
  takenAt: Schema.DateTimeUtcFromString,
  weightKg: WeightKg,
  source: WeighInSource,
  biaReading: Schema.OptionFromOptionalKey(BiaReading),
}) {}
