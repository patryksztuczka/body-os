import { MAX_REPS } from "@body-os/domain/training/set";
import { MAX_TARGET_SETS, MAX_WARM_UP_SETS } from "@body-os/domain/training/template";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { exerciseNameOf, repsText } from "../labels.ts";
import {
  addExercises,
  changeLoad,
  changeTarget,
  hasValidLoad,
  isOnWatch,
  movePlan,
  removePlan,
} from "../workout-plan.ts";
import type { ExercisePlan, TargetChange } from "../workout-plan.ts";
import { Badge, Chip, Field, IconButton, Stepper } from "./controls.tsx";
import { ExercisePickerSheet } from "./exercise-picker-sheet.tsx";

const REST_CHOICES: ReadonlyArray<number | null> = [null, 60, 90, 120, 180];

const restLabel = (seconds: number | null) =>
  seconds === null ? m.training_rest_none() : m.training_rest_seconds({ seconds });

const restChoicesWith = (seconds: number | null) =>
  REST_CHOICES.includes(seconds) ? REST_CHOICES : [...REST_CHOICES, seconds];

const planSummary = ({ target }: ExercisePlan) =>
  [
    m.training_plan_summary({ sets: target.targetSets, reps: repsText(target) }),
    ...(target.warmUpSets === 0
      ? []
      : [m.training_plan_summary_warm_up({ count: target.warmUpSets })]),
    restLabel(target.restSeconds),
  ].join(" · ");

const Setting = ({ label, children }: { readonly label: string; readonly children: ReactNode }) => (
  <View className="min-h-11 flex-row items-center justify-between gap-2">
    <Typography variant="body" className="shrink">
      {label}
    </Typography>
    {children}
  </View>
);

type PlanSettingsProps = {
  readonly plan: ExercisePlan;
  readonly onTarget: (change: TargetChange) => void;
  readonly onLoad: (load: string) => void;
  readonly testID: string;
};

const PlanSettings = ({ plan, onTarget, onLoad, testID }: PlanSettingsProps) => {
  const { target } = plan;
  const isFixed = target.loadMode === "fixed";
  const loadLabel = isFixed ? m.training_load_fixed_kg() : m.training_load_start_kg();

  return (
    <View
      className="gap-3 rounded-[20px] border border-surface-divider p-3.5"
      testID={`${testID}-settings`}
    >
      <Setting label={m.training_plan_sets()}>
        <Stepper
          label={m.training_plan_sets()}
          value={target.targetSets}
          min={1}
          max={MAX_TARGET_SETS}
          onChange={(targetSets) => onTarget({ targetSets })}
          testID={`${testID}-sets`}
        />
      </Setting>
      <Setting label={m.training_plan_reps_min()}>
        <Stepper
          label={m.training_plan_reps_min()}
          value={target.targetRepsMin}
          min={1}
          max={MAX_REPS}
          onChange={(targetRepsMin) => onTarget({ targetRepsMin })}
          testID={`${testID}-reps-min`}
        />
      </Setting>
      <Setting label={m.training_plan_reps_max()}>
        <Stepper
          label={m.training_plan_reps_max()}
          value={target.targetRepsMax}
          min={1}
          max={MAX_REPS}
          onChange={(targetRepsMax) => onTarget({ targetRepsMax })}
          testID={`${testID}-reps-max`}
        />
      </Setting>
      <Setting label={m.training_plan_warm_up()}>
        <Stepper
          label={m.training_plan_warm_up()}
          value={target.warmUpSets}
          min={0}
          max={MAX_WARM_UP_SETS}
          onChange={(warmUpSets) => onTarget({ warmUpSets })}
          testID={`${testID}-warm-up`}
        />
      </Setting>
      <View className="gap-2">
        <Typography variant="body">{m.training_plan_rest()}</Typography>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {restChoicesWith(target.restSeconds).map((seconds) => (
            <Chip
              key={seconds ?? "none"}
              label={restLabel(seconds)}
              picked={target.restSeconds === seconds}
              onPress={() => onTarget({ restSeconds: seconds })}
              testID={`${testID}-rest-${seconds ?? "none"}`}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Typography variant="body">{m.training_plan_load()}</Typography>
        <View className="flex-row gap-2" accessibilityRole="radiogroup">
          <Chip
            label={m.training_load_progression()}
            picked={!isFixed}
            onPress={() => onTarget({ loadMode: "progression" })}
            testID={`${testID}-load-progression`}
          />
          <Chip
            label={m.training_load_fixed()}
            picked={isFixed}
            onPress={() => onTarget({ loadMode: "fixed" })}
            testID={`${testID}-load-fixed`}
          />
        </View>
        <Setting label={loadLabel}>
          <Field
            label={loadLabel}
            value={plan.load}
            onChange={onLoad}
            placeholder="–"
            keyboard="decimal-pad"
            className={cn(
              "w-28 text-center font-sans-medium text-[17px]",
              hasValidLoad(plan) ? undefined : "bg-status-alert-bg",
            )}
            testID={`${testID}-load`}
          />
        </Setting>
      </View>
    </View>
  );
};

type PlanRowProps = {
  readonly plan: ExercisePlan;
  readonly open: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly onToggle: () => void;
  readonly onMove: (offset: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly onTarget: (change: TargetChange) => void;
  readonly onLoad: (load: string) => void;
  readonly testID: string;
};

const PlanRow = ({
  plan,
  open,
  first,
  last,
  onToggle,
  onMove,
  onRemove,
  onTarget,
  onLoad,
  testID,
}: PlanRowProps) => {
  const name = exerciseNameOf(plan.exercise);

  return (
    <View
      className={cn("gap-3", first ? undefined : "border-t border-surface-divider pt-3")}
      testID={testID}
    >
      <View className="flex-row items-center">
        <Pressable
          className="min-h-11 flex-1 justify-center gap-1 pr-2 active:opacity-70"
          onPress={onToggle}
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={m.training_plan_open({ name })}
          testID={`${testID}-open`}
        >
          <Typography variant="label">{name}</Typography>
          <Typography variant="caption" numeric testID={`${testID}-summary`}>
            {planSummary(plan)}
          </Typography>
          {Option.exists(plan.exercise, isOnWatch) ? undefined : (
            <Badge tone="watch" label={m.training_exercise_not_on_watch()} />
          )}
        </Pressable>
        <IconButton
          icon="up"
          onPress={() => onMove(-1)}
          disabled={first}
          accessibilityLabel={m.training_plan_up({ name })}
          tone="plain"
          testID={`${testID}-up`}
        />
        <IconButton
          icon="down"
          onPress={() => onMove(1)}
          disabled={last}
          accessibilityLabel={m.training_plan_down({ name })}
          tone="plain"
          testID={`${testID}-down`}
        />
        <IconButton
          icon="close"
          onPress={onRemove}
          accessibilityLabel={m.training_plan_remove({ name })}
          tone="plain"
          testID={`${testID}-remove`}
        />
      </View>
      {open ? (
        <PlanSettings plan={plan} onTarget={onTarget} onLoad={onLoad} testID={testID} />
      ) : undefined}
    </View>
  );
};

type ExercisePlanEditorProps = {
  readonly plans: ReadonlyArray<ExercisePlan>;
  readonly onChange: (plans: ReadonlyArray<ExercisePlan>) => void;
  readonly testID: string;
};

export const ExercisePlanEditor = ({ plans, onChange, testID }: ExercisePlanEditorProps) => {
  const haptics = useHaptics();
  const [opened, setOpened] = useState<number | undefined>(undefined);
  const [picking, setPicking] = useState(false);

  return (
    <Card testID={`${testID}-exercises`}>
      <Typography variant="label">{m.training_plan_exercises()}</Typography>
      {plans.length === 0 ? (
        <Typography variant="caption">{m.training_plan_exercises_empty()}</Typography>
      ) : undefined}
      {plans.map((plan, index) => (
        <PlanRow
          key={plan.key}
          plan={plan}
          open={opened === plan.key}
          first={index === 0}
          last={index === plans.length - 1}
          onToggle={() => setOpened(opened === plan.key ? undefined : plan.key)}
          onMove={(offset) => {
            haptics.selection();
            onChange(movePlan(plans, plan.key, offset));
          }}
          onRemove={() => {
            haptics.selection();
            onChange(removePlan(plans, plan.key));
          }}
          onTarget={(change) => onChange(changeTarget(plans, plan.key, change))}
          onLoad={(load) => onChange(changeLoad(plans, plan.key, load))}
          testID={`${testID}-exercise-${index + 1}`}
        />
      ))}
      <View className="flex-row">
        <QuietButton
          label={m.training_plan_add()}
          onPress={() => setPicking(true)}
          testID={`${testID}-add`}
        />
      </View>
      <ExercisePickerSheet
        open={picking}
        multiple
        onPick={(exercises) => {
          haptics.selection();
          onChange(addExercises(plans, exercises));
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Card>
  );
};
