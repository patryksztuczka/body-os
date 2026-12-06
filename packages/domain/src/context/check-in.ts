import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";

export const RATING_MIN = 1;

export const RATING_MAX = 5;

export const TAG_MAX_LENGTH = 40;

export const CHECK_IN_TAGS_MAX = 20;

export const NOTE_MAX_LENGTH = 280;

export const CHECK_IN_RANGE_MAX_DAYS = 366;

const rating = Schema.Int.check(Schema.isBetween({ minimum: RATING_MIN, maximum: RATING_MAX }));

export const Energy = rating.pipe(Schema.brand("Energy"));

export type Energy = typeof Energy.Type;

export const Soreness = rating.pipe(Schema.brand("Soreness"));

export type Soreness = typeof Soreness.Type;

export const Tag = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(TAG_MAX_LENGTH),
  Schema.isLowercased(),
).pipe(Schema.brand("Tag"));

export type Tag = typeof Tag.Type;

export const BUILT_IN_TAGS: ReadonlyArray<Tag> = [
  Tag.make("późna kolacja"),
  Tag.make("kofeina >15:00"),
  Tag.make("alkohol"),
  Tag.make("stres praca"),
  Tag.make("sauna"),
  Tag.make("ekrany"),
];

export const Note = Schema.Trimmed.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(NOTE_MAX_LENGTH),
).pipe(Schema.brand("Note"));

export type Note = typeof Note.Type;

export class CheckIn extends Schema.Class<CheckIn, { readonly brand: unique symbol }>("CheckIn")({
  day: Day,
  tags: Schema.Array(Tag),
  energy: Schema.NullOr(Energy),
  soreness: Schema.NullOr(Soreness),
  note: Schema.NullOr(Note),
  createdAt: Schema.DateTimeUtcFromString,
  updatedAt: Schema.DateTimeUtcFromString,
}) {}

export const NewCheckIn = Schema.Struct({
  tags: Schema.optional(Schema.Array(Tag).check(Schema.isMaxLength(CHECK_IN_TAGS_MAX))),
  energy: Schema.optional(Energy),
  soreness: Schema.optional(Soreness),
  note: Schema.optional(Note),
});

export type NewCheckIn = typeof NewCheckIn.Type;
