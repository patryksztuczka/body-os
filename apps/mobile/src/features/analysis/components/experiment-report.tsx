import { experimentReport } from "@body-os/client-runtime/diagnostics";
import type { ExperimentId, ExperimentReport } from "@body-os/domain/diagnostics/experiment";
import type { ExperimentSignalOutcome } from "@body-os/domain/diagnostics/experiment";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  formatPercentChange,
  formatSignalValue,
  resultFailureOf,
  signalLabel,
} from "../../diagnostics/index.ts";
import { Loading, Unavailable } from "./load-state.tsx";

const dash = () => m.today_fact_missing();

const Column = ({
  label,
  value,
  testID,
}: {
  readonly label: string;
  readonly value: string;
  readonly testID: string;
}) => (
  <View className="flex-1 gap-0.5">
    <Typography variant="caption" className="text-[12px] leading-4">
      {label}
    </Typography>
    <Typography variant="label" numeric className="text-[14px]" testID={testID}>
      {value}
    </Typography>
  </View>
);

const OutcomeRow = ({
  outcome,
  testID,
}: {
  readonly outcome: ExperimentSignalOutcome;
  readonly testID: string;
}) => (
  <View className="gap-2 border-t border-surface-divider pt-3" testID={testID}>
    <View className="flex-row items-baseline justify-between gap-2">
      <Typography variant="label" className="flex-1">
        {signalLabel[outcome.signal]()}
      </Typography>
      <Typography variant="caption" numeric>
        {m.experiment_report_sample({ before: outcome.baselineN, during: outcome.experimentN })}
      </Typography>
    </View>
    {outcome.status === "ready" ? (
      <View className="flex-row gap-3">
        <Column
          label={m.experiment_report_before()}
          value={
            outcome.baselineMean === null
              ? dash()
              : formatSignalValue(outcome.signal, outcome.baselineMean, outcome.unit)
          }
          testID={`${testID}-before`}
        />
        <Column
          label={m.experiment_report_during()}
          value={
            outcome.experimentMean === null
              ? dash()
              : formatSignalValue(outcome.signal, outcome.experimentMean, outcome.unit)
          }
          testID={`${testID}-during`}
        />
        <Column
          label={m.experiment_report_change()}
          value={
            outcome.percentDelta === null
              ? dash()
              : m.patterns_effect({ value: formatPercentChange(outcome.percentDelta) })
          }
          testID={`${testID}-change`}
        />
      </View>
    ) : undefined}
    <Typography variant="caption">{outcome.summary}</Typography>
  </View>
);

export const ExperimentReportDetails = ({
  report,
  testID,
}: {
  readonly report: ExperimentReport;
  readonly testID: string;
}) => (
  <View className="gap-3" testID={testID}>
    <View className="flex-row items-center justify-between gap-2">
      <Typography variant="label">{m.experiment_report_title()}</Typography>
      <Typography
        variant="caption"
        className={cn(
          "font-sans-medium",
          report.minimumSampleMet ? "text-status-ok" : "text-status-watch",
        )}
        testID={`${testID}-sample`}
      >
        {report.minimumSampleMet
          ? m.experiment_report_minimum_met()
          : m.experiment_report_minimum_missing()}
      </Typography>
    </View>
    <Typography variant="body">{report.summary}</Typography>
    {report.signals.map((outcome) => (
      <OutcomeRow key={outcome.signal} outcome={outcome} testID={`${testID}-${outcome.signal}`} />
    ))}
  </View>
);

export const ExperimentReportPanel = ({
  experimentId,
  testID,
}: {
  readonly experimentId: ExperimentId;
  readonly testID: string;
}) => {
  const result = useAtomValue(experimentReport(experimentId));
  const retry = useAtomRefresh(experimentReport(experimentId));
  const failure = resultFailureOf(result);

  if (AsyncResult.isSuccess(result)) {
    return <ExperimentReportDetails report={result.value} testID={testID} />;
  }

  return failure === undefined ? (
    <Loading testID={`${testID}-loading`} />
  ) : (
    <Unavailable reason={failure} onRetry={retry} testID={`${testID}-unavailable`} />
  );
};
