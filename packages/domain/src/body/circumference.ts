import { Schema } from "effect";

import { Day } from "./day.ts";

export const BodySite = Schema.Literals(["waist", "neck", "hips", "chest", "arm", "thigh"]);

export type BodySite = typeof BodySite.Type;

export const Centimetres = Schema.Finite.check(Schema.isBetween({ minimum: 10, maximum: 300 }));

export class Circumference extends Schema.Class<Circumference, { readonly brand: unique symbol }>(
  "Circumference",
)({
  day: Day,
  site: BodySite,
  centimetres: Centimetres,
}) {}
