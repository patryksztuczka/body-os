import { Schema } from "effect";

export const MAX_SYNC_HORIZON_DAYS = 28;

export const TrainingSyncPreferences = Schema.Struct({
  autoPushEnabled: Schema.Boolean,
  horizonDays: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_SYNC_HORIZON_DAYS })),
});

export type TrainingSyncPreferences = typeof TrainingSyncPreferences.Type;

export const DEFAULT_SYNC_PREFERENCES: TrainingSyncPreferences = {
  autoPushEnabled: true,
  horizonDays: 14,
};

export class TrainingSyncSettings extends Schema.Class<
  TrainingSyncSettings,
  { readonly brand: unique symbol }
>("TrainingSyncSettings")({
  ...TrainingSyncPreferences.fields,
  updatedAt: Schema.NullOr(Schema.DateTimeUtcFromString),
}) {}
