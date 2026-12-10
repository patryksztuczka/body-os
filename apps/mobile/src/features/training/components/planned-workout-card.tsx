import { pushWorkoutsToWatch } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import type { PlannedWorkout } from "@body-os/domain/training/planned-workout";
import type { StrengthSession } from "@body-os/domain/training/strength-session";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel } from "../calendar.ts";
import { exerciseNameOf, plannedLoadText, repsText } from "../labels.ts";
import { canBeSent, isHeavierThanLast, workoutBadges } from "../planned-workouts.ts";
import { isBodyweight } from "../session-draft.ts";
import { Badge, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { failureReason, watchRefusalReason } from "./training-failure.ts";

type PlannedExerciseRowProps = {
  readonly name: string;
  readonly bodyweight: boolean;
  readonly planned: PlannedWorkout["exercises"][number];
  readonly suggestedLoadKg: number | null;
  readonly heavier: boolean;
  readonly testID: string;
};

const PlannedExerciseRow = ({
  name,
  bodyweight,
  planned,
  suggestedLoadKg,
  heavier,
  testID,
}: PlannedExerciseRowProps) => (
  <View
    className="flex-row items-center gap-3 border-t border-surface-divider py-2.5"
    testID={testID}
  >
    <View className="flex-1 gap-0.5">
      <Typography variant="label">{name}</Typography>
      <Typography variant="caption" numeric>
        {m.training_plan_summary({ sets: planned.targetSets, reps: repsText(planned) })}
      </Typography>
    </View>
    {suggestedLoadKg === null ? undefined : (
      <View className="flex-row items-center gap-1">
        {heavier ? <Icon name="up" color={palette.statusOk} size={14} /> : undefined}
        <Typography
          variant="label"
          numeric
          className={heavier ? "text-status-ok" : "text-ink-primary"}
          accessibilityLabel={
            heavier
              ? m.training_planned_load_up({ load: plannedLoadText(suggestedLoadKg, bodyweight) })
              : plannedLoadText(suggestedLoadKg, bodyweight)
          }
          testID={`${testID}-load${heavier ? "-up" : ""}`}
        >
          {plannedLoadText(suggestedLoadKg, bodyweight)}
        </Typography>
      </View>
    )}
  </View>
);

type PlannedWorkoutCardProps = {
  readonly workout: PlannedWorkout;
  readonly today: Day;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly recentSessions: ReadonlyArray<StrengthSession>;
  readonly onStart: () => void;
  readonly onOptions: () => void;
};

export const PlannedWorkoutCard = ({
  workout,
  today,
  catalog,
  recentSessions,
  onStart,
  onOptions,
}: PlannedWorkoutCardProps) => {
  const haptics = useHaptics();
  const [pushing, push] = useAtom(pushWorkoutsToWatch, { mode: "promiseExit" });
  const [status, setStatus] = useState<Status | undefined>(undefined);
  const testID = `training-planned-${workout.id}`;
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]));
  const isPlanned = workout.status === "planned";

  const send = async () => {
    setStatus(undefined);

    const exit = await push({ day: workout.day });

    if (Exit.isFailure(exit)) {
      haptics.failure();
      setStatus({
        tone: "alert",
        text: m.training_sync_error({ reason: failureReason(exit.cause) }),
      });

      return;
    }

    const sent = exit.value.plannedWorkouts.find(({ id }) => id === workout.id);

    if (sent?.syncStatus === "failed") {
      haptics.failure();

      return;
    }

    haptics.success();
    setStatus({ tone: "ok", text: m.training_planned_sent() });
  };

  const refusal: Status | undefined =
    isPlanned && workout.syncError !== null
      ? { tone: "alert", text: watchRefusalReason(workout.syncError) }
      : undefined;

  const shownStatus = isPlanned ? (status ?? refusal) : undefined;

  return (
    <HeroCard className="gap-3" testID={testID}>
      <View className="gap-1.5">
        <Typography variant="caption" numeric>
          {longDayLabel(workout.day)}
        </Typography>
        <Typography variant="title" testID={`${testID}-title`}>
          {workout.title}
        </Typography>
        <View className="flex-row flex-wrap gap-1.5">
          {workoutBadges(workout).map(({ tone, label }, index) => (
            <Badge key={label} tone={tone} label={label} testID={`${testID}-badge-${index + 1}`} />
          ))}
        </View>
        {workout.note === null ? undefined : (
          <Typography variant="caption">{workout.note}</Typography>
        )}
      </View>
      <View className={cn(workout.status === "skipped" ? "opacity-50" : undefined)}>
        {workout.exercises.map((planned, index) => {
          const exercise = Option.fromUndefinedOr(byId.get(planned.exerciseId));

          return (
            <PlannedExerciseRow
              key={`${planned.exerciseId}-${index}`}
              name={exerciseNameOf(exercise)}
              bodyweight={Option.exists(exercise, isBodyweight)}
              planned={planned}
              suggestedLoadKg={isPlanned ? planned.suggestedLoadKg : null}
              heavier={isPlanned && isHeavierThanLast(planned, recentSessions)}
              testID={`${testID}-exercise-${index + 1}`}
            />
          );
        })}
      </View>
      <View className="gap-2">
        {isPlanned ? (
          <PrimaryButton
            label={m.training_planned_start()}
            onPress={onStart}
            testID={`${testID}-start`}
          />
        ) : undefined}
        {shownStatus === undefined ? undefined : (
          <StatusLine status={shownStatus} testID={`${testID}-status`} />
        )}
        <View className="flex-row gap-2">
          {canBeSent(workout, today) ? (
            <View className="flex-1">
              <QuietButton
                label={pushing.waiting ? m.training_sync_pushing() : m.training_planned_send()}
                onPress={() => void send()}
                disabled={pushing.waiting}
                testID={`${testID}-send`}
              />
            </View>
          ) : undefined}
          <View className={canBeSent(workout, today) ? "shrink-0" : "flex-1"}>
            <QuietButton
              label={m.training_planned_options()}
              onPress={onOptions}
              testID={`${testID}-options`}
            />
          </View>
        </View>
      </View>
    </HeroCard>
  );
};
