import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";

export class DiagnosticsPeriodInvalidError extends Schema.TaggedError<
  DiagnosticsPeriodInvalidError,
  { readonly brand: unique symbol }
>()(
  "DiagnosticsPeriodInvalidError",
  {
    from: Day,
    to: Day,
  },
  { httpApiStatus: 400 },
) {}

export class DailyAssessmentNotFoundError extends Schema.TaggedError<
  DailyAssessmentNotFoundError,
  { readonly brand: unique symbol }
>()(
  "DailyAssessmentNotFoundError",
  {
    day: Day,
  },
  { httpApiStatus: 404 },
) {}
