import type {
  DailyAssessmentNotFoundError,
  DiagnosticsPeriodInvalidError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import { Schema } from "effect";

import type { CheckInStorageError } from "../context/index.ts";
import type { TelemetryStorageError } from "../telemetry/index.ts";

export class DiagnosticsStorageError extends Schema.TaggedError<
  DiagnosticsStorageError,
  { readonly brand: unique symbol }
>()("DiagnosticsStorageError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export type DiagnosticsServiceError =
  | DiagnosticsStorageError
  | DiagnosticsPeriodInvalidError
  | DailyAssessmentNotFoundError
  | TelemetryStorageError
  | CheckInStorageError;
