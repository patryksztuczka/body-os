import { Schema } from "effect";

import { Day } from "../telemetry/day.ts";
import { ExperimentId, ExperimentStatus } from "./experiment.ts";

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

export class DiagnosticsPeriodTooLongError extends Schema.TaggedError<
  DiagnosticsPeriodTooLongError,
  { readonly brand: unique symbol }
>()(
  "DiagnosticsPeriodTooLongError",
  {
    from: Day,
    to: Day,
    maximumDays: Schema.Int,
  },
  { httpApiStatus: 400 },
) {}

export class ExperimentNotFoundError extends Schema.TaggedError<
  ExperimentNotFoundError,
  { readonly brand: unique symbol }
>()("ExperimentNotFoundError", { id: ExperimentId }, { httpApiStatus: 404 }) {}

export class ExperimentPeriodInvalidError extends Schema.TaggedError<
  ExperimentPeriodInvalidError,
  { readonly brand: unique symbol }
>()(
  "ExperimentPeriodInvalidError",
  {
    startDay: Day,
    endDay: Day,
    minimumDays: Schema.Int,
    maximumDays: Schema.Int,
  },
  { httpApiStatus: 400 },
) {}

export class AdherenceDayOutsideExperimentError extends Schema.TaggedError<
  AdherenceDayOutsideExperimentError,
  { readonly brand: unique symbol }
>()(
  "AdherenceDayOutsideExperimentError",
  {
    id: ExperimentId,
    day: Day,
    startDay: Day,
    endDay: Day,
  },
  { httpApiStatus: 400 },
) {}

export class ExperimentAlreadyEndedError extends Schema.TaggedError<
  ExperimentAlreadyEndedError,
  { readonly brand: unique symbol }
>()(
  "ExperimentAlreadyEndedError",
  {
    id: ExperimentId,
    status: ExperimentStatus,
  },
  { httpApiStatus: 409 },
) {}
