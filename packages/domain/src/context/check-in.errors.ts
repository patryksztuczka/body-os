import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";

export class CheckInNotFoundError extends Schema.TaggedError<
  CheckInNotFoundError,
  { readonly brand: unique symbol }
>()("CheckInNotFoundError", { day: Day }, { httpApiStatus: 404 }) {}

export class DayRangeInvalidError extends Schema.TaggedError<
  DayRangeInvalidError,
  { readonly brand: unique symbol }
>()(
  "DayRangeInvalidError",
  { from: Day, to: Day, maximumDays: Schema.Int },
  { httpApiStatus: 422 },
) {}
