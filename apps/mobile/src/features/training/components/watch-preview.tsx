import { MAX_WATCH_STEPS } from "@body-os/domain/training/planned-workout";
import { cn } from "@body-os/ui/lib/utils";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { exerciseNameOf, repsText } from "../labels.ts";
import { hasValidLoad, watchPreviewOf } from "../workout-plan.ts";
import type { ExercisePlan } from "../workout-plan.ts";

const stepText = (plan: ExercisePlan) => {
  const reps = m.training_watch_step_reps({ reps: repsText(plan.target) });

  if (plan.target.loadMode === "progression") return m.training_watch_step_progression({ reps });

  return plan.load.trim() === "" || !hasValidLoad(plan)
    ? reps
    : m.training_watch_step_load({ reps, load: plan.load.trim().replace(".", ",") });
};

const warningOf = (plans: ReadonlyArray<ExercisePlan>) => {
  const { tooLong, notOnWatch } = watchPreviewOf(plans);

  return [
    ...(tooLong ? [m.training_watch_too_long({ max: MAX_WATCH_STEPS })] : []),
    ...(notOnWatch.length === 0
      ? []
      : [
          m.training_watch_unmapped({
            names: notOnWatch.map(({ exercise }) => exerciseNameOf(exercise)).join(", "),
          }),
        ]),
  ];
};

type WatchPreviewProps = {
  readonly plans: ReadonlyArray<ExercisePlan>;
  readonly testID: string;
};

export const WatchPreview = ({ plans, testID }: WatchPreviewProps) => {
  const { steps } = watchPreviewOf(plans);
  const warnings = warningOf(plans);
  const example = plans[0];

  return (
    <View
      className={cn(
        "flex-row gap-3 rounded-[20px] px-4 py-3",
        warnings.length === 0 ? "bg-surface-card" : "bg-status-watch-bg",
      )}
      testID={testID}
    >
      <Icon
        name="wristwatch"
        color={warnings.length === 0 ? palette.tintPrimary : palette.statusWatch}
        size={20}
      />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Typography variant="label">{m.training_watch_preview_title()}</Typography>
          <Typography variant="label" numeric testID={`${testID}-steps`}>
            {m.training_watch_steps({ steps, max: MAX_WATCH_STEPS })}
          </Typography>
        </View>
        <Typography variant="caption" numeric numberOfLines={1} testID={`${testID}-example`}>
          {example === undefined
            ? m.training_watch_preview_empty()
            : m.training_watch_preview_example({
                name: exerciseNameOf(example.exercise),
                step: stepText(example),
              })}
        </Typography>
        {warnings.map((warning) => (
          <Typography
            key={warning}
            variant="caption"
            className="text-status-watch"
            testID={`${testID}-warning`}
          >
            {warning}
          </Typography>
        ))}
      </View>
    </View>
  );
};
