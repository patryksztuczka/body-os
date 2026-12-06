import { Schema } from "effect";

import { EatenAt, LoggedServing } from "./food-entry.ts";
import { Product } from "./product.ts";
import { Amount } from "./serving.ts";

export const RECENT_FOODS_DAYS = 30;

export const RECENT_FOODS_LIMIT_DEFAULT = 20;

export const RECENT_FOODS_LIMIT_MAX = 50;

export const RecentFoodsLimit = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: RECENT_FOODS_LIMIT_MAX }),
);

export class RecentFood extends Schema.Class<RecentFood, { readonly brand: unique symbol }>(
  "RecentFood",
)({
  food: Product,
  amount: Amount,
  serving: Schema.NullOr(LoggedServing),
  lastEatenAt: EatenAt,
}) {}
