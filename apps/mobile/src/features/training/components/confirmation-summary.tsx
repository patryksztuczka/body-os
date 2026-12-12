import type { Exercise } from "@body-os/domain/training/exercise";
import type { ExerciseProgress, WorkoutConfirmation } from "@body-os/domain/training/training-load";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText, formatDecimal, formatSignedDecimal } from "../../../shared/decimal.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel } from "../calendar.ts";
import { exerciseNameOf, plural, sessionTitle } from "../labels.ts";

const TEST_ID = "training-confirmation";

const deltaText = ({ e1rm, e1rmDeltaKg }: ExerciseProgress) => {
  if (e1rm === null) return undefined;

  return e1rmDeltaKg === null
    ? m.training_confirmation_first()
    : m.training_kg({ load: formatSignedDecimal(e1rmDeltaKg, 1) });
};

const ProgressRow = ({
  progress,
  name,
}: {
  readonly progress: ExerciseProgress;
  readonly name: string;
}) => {
  const { exerciseId, e1rm, e1rmDeltaKg, nextLoadKg } = progress;
  const testID = `${TEST_ID}-${exerciseId}`;
  const delta = deltaText(progress);

  return (
    <View
      className="flex-row items-center gap-3 border-t border-surface-divider pt-3"
      testID={testID}
    >
      <View className="flex-1 gap-0.5">
        <Typography variant="label">{name}</Typography>
        {nextLoadKg === null ? undefined : (
          <Typography variant="caption" numeric testID={`${testID}-next`}>
            {m.training_confirmation_next({ load: decimalText(nextLoadKg) })}
          </Typography>
        )}
      </View>
      <View className="items-end gap-0.5">
        <Typography variant="label" numeric testID={`${testID}-e1rm`}>
          {e1rm === null ? "–" : m.training_kg({ load: formatDecimal(e1rm, 1) })}
        </Typography>
        {delta === undefined ? undefined : (
          <Typography
            variant="caption"
            numeric
            className={cn(e1rmDeltaKg !== null && e1rmDeltaKg > 0 ? "text-status-ok" : undefined)}
            testID={`${testID}-delta`}
          >
            {delta}
          </Typography>
        )}
      </View>
    </View>
  );
};

type ConfirmationSummaryProps = {
  readonly confirmation: WorkoutConfirmation;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly remainingDrafts?: number;
  readonly onNextDraft?: (() => void) | undefined;
  readonly onDone: () => void;
};

export const ConfirmationSummary = ({
  confirmation: { strengthSession, progress, stalePlannedWorkouts },
  catalog,
  remainingDrafts = 0,
  onNextDraft,
  onDone,
}: ConfirmationSummaryProps) => (
  <>
    <HeroCard className="gap-1.5" testID={TEST_ID}>
      <Typography variant="caption" numeric>
        {longDayLabel(strengthSession.day)}
      </Typography>
      <Typography variant="title">{sessionTitle(strengthSession, [])}</Typography>
      {stalePlannedWorkouts === 0 ? undefined : (
        <Typography variant="caption" numeric testID={`${TEST_ID}-planned`}>
          {plural(stalePlannedWorkouts, {
            one: m.training_confirmation_stale_one,
            few: m.training_confirmation_stale_many,
            many: m.training_confirmation_stale_many,
          })}
        </Typography>
      )}
    </HeroCard>
    <Card>
      <Typography variant="title">{m.training_confirmation_e1rm()}</Typography>
      {progress.map((entry) => (
        <ProgressRow
          key={entry.exerciseId}
          progress={entry}
          name={exerciseNameOf(
            Option.fromUndefinedOr(catalog.find(({ id }) => id === entry.exerciseId)),
          )}
        />
      ))}
    </Card>
    {onNextDraft !== undefined && remainingDrafts > 0 ? (
      <View className="gap-2">
        <PrimaryButton
          label={plural(remainingDrafts, {
            one: m.training_confirmation_next_draft_one,
            few: m.training_confirmation_next_draft_few,
            many: m.training_confirmation_next_draft_many,
          })}
          onPress={onNextDraft}
          testID={`${TEST_ID}-next-draft`}
        />
        <QuietButton
          surface="card"
          label={m.training_confirmation_done()}
          onPress={onDone}
          testID={`${TEST_ID}-done`}
        />
      </View>
    ) : (
      <PrimaryButton
        label={m.training_confirmation_done()}
        onPress={onDone}
        testID={`${TEST_ID}-done`}
      />
    )}
  </>
);
