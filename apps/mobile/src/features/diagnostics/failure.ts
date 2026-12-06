import type { DiagnosticsClientError } from "@body-os/client-runtime/diagnostics";
import type {
  AdherenceDayOutsideExperimentError,
  DiagnosticsPeriodInvalidError,
  DiagnosticsPeriodTooLongError,
  ExperimentAlreadyEndedError,
  ExperimentNotFoundError,
  ExperimentPeriodInvalidError,
} from "@body-os/domain/diagnostics/diagnostics.errors";
import { Cause, Match, Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import { m } from "../../paraglide/messages.js";

export type DiagnosticsFailure =
  | DiagnosticsClientError
  | DiagnosticsPeriodInvalidError
  | DiagnosticsPeriodTooLongError
  | ExperimentNotFoundError
  | ExperimentAlreadyEndedError
  | ExperimentPeriodInvalidError
  | AdherenceDayOutsideExperimentError;

export const failureReasonOf = (error: DiagnosticsFailure): string =>
  Match.valueTags(error, {
    DiagnosticsUnavailableError: ({ reason }) => reason,
    UnauthorizedError: () => m.auth_session_expired(),
    DiagnosticsPeriodInvalidError: () => m.diagnostics_period_invalid(),
    DiagnosticsPeriodTooLongError: () => m.diagnostics_period_invalid(),
    ExperimentNotFoundError: () => m.diagnostics_experiment_not_found(),
    ExperimentAlreadyEndedError: () => m.diagnostics_experiment_already_ended(),
    ExperimentPeriodInvalidError: () => m.diagnostics_experiment_period_invalid(),
    AdherenceDayOutsideExperimentError: () => m.diagnostics_day_outside_experiment(),
  });

export const causeReasonOf = (cause: Cause.Cause<DiagnosticsFailure>): string =>
  Option.match(Cause.findErrorOption(cause), {
    onNone: () => String(Cause.squash(cause)),
    onSome: failureReasonOf,
  });

export const resultFailureOf = <A>(
  result: AsyncResult.AsyncResult<A, DiagnosticsFailure>,
): string | undefined =>
  AsyncResult.matchWithError(result, {
    onInitial: () => undefined,
    onSuccess: () => undefined,
    onError: failureReasonOf,
    onDefect: (defect) => String(defect),
  });
