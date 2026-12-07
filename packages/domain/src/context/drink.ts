import { DateTime, Schema } from "effect";

import { Day } from "../telemetry/day.ts";

export const DRINK_KINDS = ["coffee", "alcohol", "water"] as const;

export const WATER_GOAL_GLASSES_MIN = 1;

export const WATER_GOAL_GLASSES_MAX = 20;

export const GLASS_ML_MIN = 100;

export const GLASS_ML_MAX = 1000;

export const DrinkId = Schema.String.check(Schema.isUUID()).pipe(Schema.brand("DrinkId"));

export type DrinkId = typeof DrinkId.Type;

export const DrinkKind = Schema.Literals(DRINK_KINDS);

export type DrinkKind = typeof DrinkKind.Type;

export const DrunkAt = Schema.DateTimeZonedFromString;

export const WaterGlasses = Schema.Int.check(
  Schema.isBetween({ minimum: WATER_GOAL_GLASSES_MIN, maximum: WATER_GOAL_GLASSES_MAX }),
).pipe(Schema.brand("WaterGlasses"));

export type WaterGlasses = typeof WaterGlasses.Type;

export const GlassMl = Schema.Int.check(
  Schema.isBetween({ minimum: GLASS_ML_MIN, maximum: GLASS_ML_MAX }),
).pipe(Schema.brand("GlassMl"));

export type GlassMl = typeof GlassMl.Type;

export class Drink extends Schema.Class<Drink, { readonly brand: unique symbol }>("Drink")({
  id: DrinkId,
  kind: DrinkKind,
  day: Day,
  drunkAt: DrunkAt,
}) {}

export const NewDrink = Schema.Struct({
  id: DrinkId,
  kind: DrinkKind,
  drunkAt: Schema.optional(DrunkAt),
});

export type NewDrink = typeof NewDrink.Type;

export class WaterGoal extends Schema.Class<WaterGoal, { readonly brand: unique symbol }>(
  "WaterGoal",
)({
  glasses: WaterGlasses,
  glassMl: GlassMl,
}) {}

export const DEFAULT_WATER_GOAL = new WaterGoal({
  glasses: WaterGlasses.make(8),
  glassMl: GlassMl.make(250),
});

export class DrinkDay extends Schema.Class<DrinkDay, { readonly brand: unique symbol }>("DrinkDay")(
  {
    day: Day,
    drinks: Schema.Array(Drink),
    waterGoal: WaterGoal,
  },
) {}

export const dayOfDrunkAt = (drunkAt: DateTime.Zoned): Day =>
  Day.make(DateTime.formatIsoDate(drunkAt));
