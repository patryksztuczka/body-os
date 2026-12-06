import { dailyCockpit, endExperiment, experimentReport } from "@body-os/client-runtime/diagnostics";
import type { Experiment, ExperimentEnding } from "@body-os/domain/diagnostics/experiment";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { Exit } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { AdherencePrompt, causeReasonOf } from "../../diagnostics/index.ts";
import { periodLabel } from "../period.ts";
import { ExperimentReportPanel } from "./experiment-report.tsx";

const dash = () => m.today_fact_missing();

const EndChoice = ({
  experiment,
  onKeep,
}: {
  readonly experiment: Experiment;
  readonly onKeep: () => void;
}) => {
  const [ending, end] = useAtom(endExperiment, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const haptics = useHaptics();
  const testID = `experiment-${experiment.id}-end`;

  const finish = async (status: ExperimentEnding) => {
    setFailure(undefined);

    const exit = await end({ experimentId: experiment.id, status });

    if (Exit.isSuccess(exit)) {
      haptics.success();

      return;
    }

    haptics.failure();
    setFailure(causeReasonOf(exit.cause));
  };

  return (
    <View className="gap-3 rounded-[20px] bg-surface-quiet p-4" testID={`${testID}-choice`}>
      <Typography variant="label">{m.experiment_end_question()}</Typography>
      <View className="flex-row flex-wrap gap-2">
        <PrimaryButton
          label={m.experiment_end_completed()}
          onPress={() => void finish("completed")}
          disabled={ending.waiting}
          testID={`${testID}-completed`}
        />
        <QuietButton
          label={m.experiment_end_cancelled()}
          onPress={() => void finish("cancelled")}
          disabled={ending.waiting}
          testID={`${testID}-cancelled`}
        />
        <QuietButton label={m.experiment_end_keep()} onPress={onKeep} testID={`${testID}-keep`} />
      </View>
      {failure === undefined ? undefined : (
        <Typography variant="caption" className="text-status-alert" testID={`${testID}-failure`}>
          {m.experiment_end_failed({ reason: failure })}
        </Typography>
      )}
    </View>
  );
};

export const ActiveExperimentCard = ({
  experiment,
  today,
}: {
  readonly experiment: Experiment;
  readonly today: Day;
}) => {
  const report = useAtomValue(experimentReport(experiment.id));
  const cockpit = useAtomValue(dailyCockpit(today));
  const [showReport, setShowReport] = useState(false);
  const [ending, setEnding] = useState(false);
  const testID = `experiment-${experiment.id}`;
  const adherence = AsyncResult.isSuccess(report) ? report.value.adherence : undefined;

  const todayEntry = AsyncResult.isSuccess(cockpit)
    ? cockpit.value.experiments.find((entry) => entry.experiment.id === experiment.id)
    : undefined;

  return (
    <>
      <Card testID={testID}>
        <View className="gap-1">
          <Typography variant="caption">
            {m.experiment_active()} · {periodLabel(experiment.startDay, experiment.endDay)}
          </Typography>
          <Typography variant="title">{experiment.intervention}</Typography>
          <Typography variant="body">
            {m.experiment_hypothesis({ hypothesis: experiment.hypothesis })}
          </Typography>
        </View>
        <View className="flex-row items-center gap-4 border-t border-surface-divider pt-4">
          <Tile>
            <Typography variant="label" numeric testID={`${testID}-elapsed`}>
              {adherence === undefined ? dash() : adherence.elapsedDays}
            </Typography>
          </Tile>
          <View className="flex-1 gap-0.5">
            <Typography variant="label" numeric testID={`${testID}-progress`}>
              {adherence === undefined
                ? dash()
                : m.experiment_progress({
                    day: adherence.elapsedDays,
                    days: adherence.plannedDays,
                  })}
            </Typography>
            <Typography variant="caption" numeric testID={`${testID}-adherence`}>
              {adherence === undefined
                ? dash()
                : adherence.adherenceRate === null
                  ? m.experiment_adherence_none()
                  : `${m.experiment_adherence_rate({
                      rate: Math.round(adherence.adherenceRate),
                    })} · ${m.experiment_adherence_logged({
                      adhered: adherence.adheredDays,
                      logged: adherence.loggedDays,
                    })}`}
            </Typography>
          </View>
        </View>
        <View className="flex-row flex-wrap gap-2">
          <QuietButton
            label={showReport ? m.experiment_report_hide() : m.experiment_report_show()}
            onPress={() => setShowReport((shown) => !shown)}
            testID={`${testID}-report-toggle`}
          />
          {ending ? undefined : (
            <QuietButton
              label={m.experiment_end()}
              onPress={() => setEnding(true)}
              testID={`${testID}-end`}
            />
          )}
        </View>
        {ending ? <EndChoice experiment={experiment} onKeep={() => setEnding(false)} /> : undefined}
        {showReport ? (
          <ExperimentReportPanel experimentId={experiment.id} testID={`${testID}-report`} />
        ) : undefined}
      </Card>
      {todayEntry === undefined ? undefined : (
        <AdherencePrompt entry={todayEntry} day={today} testID={`${testID}-today`} />
      )}
    </>
  );
};
