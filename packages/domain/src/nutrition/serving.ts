import { Schema } from "effect";

export const SERVING_NAME_MAX_LENGTH = 40;

export const AMOUNT_MAX = 100_000;

export const ServingName = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(SERVING_NAME_MAX_LENGTH),
).pipe(Schema.brand("ServingName"));

export type ServingName = typeof ServingName.Type;

export const Amount = Schema.Finite.check(
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(AMOUNT_MAX),
);

export class Serving extends Schema.Class<Serving, { readonly brand: unique symbol }>("Serving")({
  name: ServingName,
  amount: Amount,
}) {}
