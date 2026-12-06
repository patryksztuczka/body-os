import { experiments } from "@body-os/client-runtime/diagnostics";
import type { Experiment } from "@body-os/domain/diagnostics/experiment";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { SkeletonButton, SkeletonLine, SkeletonTile } from "../../../shared/ui/skeleton-line.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { resultFailureOf } from "../../diagnostics/index.ts";
import { periodLabel } from "../period.ts";
import { ActiveExperimentCard } from "./experiment-card.tsx";
import { ExperimentReportPanel } from "./experiment-report.tsx";
import { Loading, Unavailable } from "./load-state.tsx";
import { StartExperimentSheet } from "./start-experiment-sheet.tsx";

const endedLabel = {
  active: m.experiment_active,
  completed: m.experiment_status_completed,
  cancelled: m.experiment_status_cancelled,
} as const;

const ExperimentsSkeleton = () => (
  <Card>
    <View className="gap-1">
      <SkeletonLine variant="caption" width="50%" />
      <SkeletonLine variant="title" width="70%" />
      <View>
        <SkeletonLine variant="body" width="100%" />
        <SkeletonLine variant="body" width="60%" />
      </View>
    </View>
    <View className="flex-row items-center gap-4 border-t border-surface-divider pt-4">
      <SkeletonTile />
      <View className="flex-1 gap-0.5">
        <SkeletonLine variant="body" width="40%" />
        <SkeletonLine variant="caption" width="75%" />
      </View>
    </View>
    <View className="flex-row gap-2">
      <SkeletonButton width={130} />
      <SkeletonButton width={110} />
    </View>
  </Card>
);

const HistoryRow = ({ experiment }: { readonly experiment: Experiment }) => {
  const [showReport, setShowReport] = useState(false);
  const testID = `experiment-history-${experiment.id}`;

  return (
    <View className="gap-3 border-t border-surface-divider pt-3" testID={testID}>
      <View className="flex-row items-center gap-3">
        <View className="flex-1 gap-0.5">
          <Typography variant="label">{experiment.intervention}</Typography>
          <Typography variant="caption">
            {endedLabel[experiment.status]()} ·{" "}
            {periodLabel(experiment.startDay, experiment.endDay)}
          </Typography>
        </View>
        <QuietButton
          label={showReport ? m.experiment_report_hide() : m.experiment_report_show()}
          onPress={() => setShowReport((shown) => !shown)}
          testID={`${testID}-report-toggle`}
        />
      </View>
      {showReport ? (
        <ExperimentReportPanel experimentId={experiment.id} testID={`${testID}-report`} />
      ) : undefined}
    </View>
  );
};

const ExperimentCards = ({
  all,
  today,
  onStart,
}: {
  readonly all: ReadonlyArray<Experiment>;
  readonly today: Day;
  readonly onStart: () => void;
}) => {
  const active = all.filter((experiment) => experiment.status === "active");
  const ended = all.filter((experiment) => experiment.status !== "active");

  return (
    <>
      {active.length === 0 ? (
        <Card testID="experiment-none">
          <Typography variant="title">{m.experiment_none_title()}</Typography>
          <Typography variant="body">{m.experiment_none_body()}</Typography>
          <View className="flex-row">
            <PrimaryButton label={m.experiment_new()} onPress={onStart} testID="experiment-new" />
          </View>
        </Card>
      ) : (
        <>
          {active.map((experiment) => (
            <ActiveExperimentCard key={experiment.id} experiment={experiment} today={today} />
          ))}
          <View className="flex-row justify-center">
            <PrimaryButton label={m.experiment_new()} onPress={onStart} testID="experiment-new" />
          </View>
        </>
      )}
      {ended.length === 0 ? undefined : (
        <Card testID="experiment-history">
          <Typography variant="title">{m.experiment_history_title()}</Typography>
          {ended.map((experiment) => (
            <HistoryRow key={experiment.id} experiment={experiment} />
          ))}
        </Card>
      )}
    </>
  );
};

export const ExperimentView = ({ today }: { readonly today: Day }) => {
  const result = useAtomValue(experiments);
  const retry = useAtomRefresh(experiments);
  const [starting, setStarting] = useState(false);
  const failure = resultFailureOf(result);

  return (
    <View className="gap-4" testID="analysis-experiment">
      {AsyncResult.isSuccess(result) ? (
        <ExperimentCards all={result.value} today={today} onStart={() => setStarting(true)} />
      ) : failure === undefined ? (
        <Loading testID="experiment-loading">
          <ExperimentsSkeleton />
        </Loading>
      ) : (
        <Unavailable reason={failure} onRetry={retry} testID="experiment-unavailable" />
      )}
      <StartExperimentSheet today={today} open={starting} onClose={() => setStarting(false)} />
    </View>
  );
};
