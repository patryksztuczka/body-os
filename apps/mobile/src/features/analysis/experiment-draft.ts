import { BASELINE_SIGNALS } from "@body-os/domain/diagnostics/diagnostics";
import type { BaselineSignal } from "@body-os/domain/diagnostics/diagnostics";
import {
  EXPERIMENT_MAX_TARGET_SIGNALS,
  Hypothesis,
  Intervention,
  TargetSignals,
} from "@body-os/domain/diagnostics/experiment";
import type { NewExperiment } from "@body-os/domain/diagnostics/experiment";
import { Day } from "@body-os/domain/telemetry/day";
import { DateTime, Option, Result, Schema } from "effect";

export const DURATION_CHOICES = [7, 14, 21, 28] as const;

export const SIGNAL_CHOICES: ReadonlyArray<BaselineSignal> = BASELINE_SIGNALS;

export type ExperimentDraft = {
  readonly intervention: string;
  readonly hypothesis: string;
  readonly days: number;
  readonly signals: ReadonlyArray<BaselineSignal>;
};

export type DraftProblem = "intervention" | "hypothesis" | "signals";

export const emptyDraft: ExperimentDraft = {
  intervention: "",
  hypothesis: "",
  days: 14,
  signals: [],
};

export const hasRoomForSignal = (draft: ExperimentDraft) =>
  draft.signals.length < EXPERIMENT_MAX_TARGET_SIGNALS;

export const toggleSignal = (draft: ExperimentDraft, signal: BaselineSignal): ExperimentDraft => {
  if (draft.signals.includes(signal)) {
    return { ...draft, signals: draft.signals.filter((picked) => picked !== signal) };
  }

  return hasRoomForSignal(draft) ? { ...draft, signals: [...draft.signals, signal] } : draft;
};

export const endDayOf = (startDay: Day, days: number): Day =>
  Day.make(DateTime.formatIsoDate(DateTime.add(DateTime.makeUnsafe(startDay), { days: days - 1 })));

export const newExperimentFrom = (
  draft: ExperimentDraft,
  startDay: Day,
): Result.Result<NewExperiment, DraftProblem> => {
  const intervention = Schema.decodeOption(Intervention)(draft.intervention.trim());
  const hypothesis = Schema.decodeOption(Hypothesis)(draft.hypothesis.trim());
  const targetSignals = Schema.decodeOption(TargetSignals)(draft.signals);

  if (Option.isNone(intervention)) return Result.fail("intervention");

  if (Option.isNone(hypothesis)) return Result.fail("hypothesis");

  if (Option.isNone(targetSignals)) return Result.fail("signals");

  return Result.succeed({
    intervention: intervention.value,
    hypothesis: hypothesis.value,
    startDay,
    endDay: endDayOf(startDay, draft.days),
    targetSignals: targetSignals.value,
  });
};
