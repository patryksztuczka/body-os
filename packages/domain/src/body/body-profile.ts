import { Schema } from "effect";

export const Sex = Schema.Literals(["male", "female"]);

export type Sex = typeof Sex.Type;

export const HeightCm = Schema.Finite.check(Schema.isBetween({ minimum: 100, maximum: 250 }));

export class BodyProfile extends Schema.Class<BodyProfile, { readonly brand: unique symbol }>(
  "BodyProfile",
)({
  heightCm: HeightCm,
  sex: Sex,
}) {}
