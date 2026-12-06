import { logExperimentAdherence } from "@body-os/client-runtime/diagnostics";
import type { ExperimentDay } from "@body-os/domain/diagnostics/daily-cockpit";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtom } from "@effect/atom-react";
import { Exit } from "effect";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { ActionPromptCard } from "../../../shared/ui/action-prompt-card.tsx";
import { causeReasonOf } from "../failure.ts";

type AdherencePromptProps = {
  readonly entry: ExperimentDay;
  readonly day: Day;
  readonly testID: string;
};

const bodyOf = (entry: ExperimentDay) => {
  const progress = { day: entry.dayOfExperiment, days: entry.plannedDays };

  if (entry.adherence === null) return m.today_experiment_question(progress);

  return entry.adherence.adhered
    ? m.today_experiment_logged_yes(progress)
    : m.today_experiment_logged_no(progress);
};

export const AdherencePrompt = ({ entry, day, testID }: AdherencePromptProps) => {
  const [saving, save] = useAtom(logExperimentAdherence, { mode: "promiseExit" });
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const haptics = useHaptics();

  const log = async (adhered: boolean) => {
    haptics.selection();
    setFailure(undefined);

    const exit = await save({ experimentId: entry.experiment.id, day, adhered });

    if (Exit.isSuccess(exit)) {
      haptics.success();

      return;
    }

    haptics.failure();
    setFailure(causeReasonOf(exit.cause));
  };

  return (
    <ActionPromptCard
      title={entry.experiment.intervention}
      body={failure === undefined ? bodyOf(entry) : m.today_experiment_failed({ reason: failure })}
      actionLabel={m.experiment_adherence_yes()}
      onAction={() => void log(true)}
      secondaryAction={{ label: m.experiment_adherence_no(), onPress: () => void log(false) }}
      actionDisabled={saving.waiting}
      testID={testID}
    />
  );
};
