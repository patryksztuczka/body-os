import { Schema } from "effect";

export const Day = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
).pipe(Schema.brand("Day"));

export type Day = typeof Day.Type;
