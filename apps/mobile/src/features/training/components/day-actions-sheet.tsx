import {
  applyRecoveryAdjustment,
  removePlannedWorkout,
  reschedulePlannedWorkout,
  updatePlannedWorkout,
} from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import { WorkoutTitle } from "@body-os/domain/training/planned-workout";
import type { PlannedWorkout, RecurrenceScope } from "@body-os/domain/training/planned-workout";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema, Struct } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { longDayLabel } from "../calendar.ts";
import { plansOf, targetsOf } from "../workout-plan.ts";
import { Chip, Field, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { DayField } from "./day-field.tsx";
import { ExercisePlanEditor } from "./exercise-plan-editor.tsx";
import { failureReason } from "./training-failure.ts";
import type { TrainingFailure } from "./training-failure.ts";
import { TrainingSheet } from "./training-sheet.tsx";
import { WatchPreview } from "./watch-preview.tsx";

const TEST_ID = "training-day-actions";

const decodeTitle = Schema.decodeOption(WorkoutTitle);

type Step = "menu" | "move" | "edit" | "remove";

const SCOPES: ReadonlyArray<{ readonly scope: RecurrenceScope; readonly label: () => string }> = [
  { scope: "single", label: m.training_scope_single },
  { scope: "following", label: m.training_scope_following },
];

const useOutcome = (onDone: () => void) => {
  const haptics = useHaptics();
  const [status, setStatus] = useState<Status | undefined>(undefined);

  const refuse = (text: string) => {
    haptics.failure();
    setStatus({ tone: "alert", text });
  };

  const settle = async <A,>(change: Promise<Exit.Exit<A, TrainingFailure>>) => {
    setStatus(undefined);

    const exit = await change;

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onDone();
  };

  return { status, refuse, settle };
};

type ScopeFieldProps = {
  readonly workout: PlannedWorkout;
  readonly scope: RecurrenceScope;
  readonly onChange: (scope: RecurrenceScope) => void;
};

const ScopeField = ({ workout, scope, onChange }: ScopeFieldProps) =>
  workout.recurrenceGroupId === null ? undefined : (
    <Card testID={`${TEST_ID}-scope`}>
      <Typography variant="label">{m.training_scope()}</Typography>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
        {SCOPES.map((choice) => (
          <Chip
            key={choice.scope}
            label={choice.label()}
            picked={scope === choice.scope}
            onPress={() => onChange(choice.scope)}
            testID={`${TEST_ID}-scope-${choice.scope}`}
          />
        ))}
      </View>
    </Card>
  );

type StepFooterProps = {
  readonly status: Status | undefined;
  readonly label: string;
  readonly disabled: boolean;
  readonly onSubmit: () => void;
  readonly onBack: () => void;
  readonly children?: ReactNode;
};

const StepFooter = ({ status, label, disabled, onSubmit, onBack, children }: StepFooterProps) => (
  <>
    {children}
    <StatusLine status={status} testID={`${TEST_ID}-notice`} />
    <View className="flex-row gap-2">
      <View className="flex-1">
        <QuietButton
          label={m.training_day_actions_back()}
          surface="card"
          onPress={onBack}
          testID={`${TEST_ID}-back`}
        />
      </View>
      <View className="flex-1">
        <PrimaryButton
          label={label}
          onPress={onSubmit}
          disabled={disabled}
          testID={`${TEST_ID}-submit`}
        />
      </View>
    </View>
  </>
);

type ActionRowProps = {
  readonly icon: IconName;
  readonly label: string;
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly testID: string;
};

const ActionRow = ({ icon, label, hint, disabled = false, onPress, testID }: ActionRowProps) => (
  <Pressable
    className="min-h-14 flex-row items-center gap-3 py-2 active:opacity-70 disabled:opacity-50"
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Icon name={icon} color={palette.tintPrimary} size={20} />
    <View className="flex-1 gap-0.5">
      <Typography variant="label">{label}</Typography>
      {hint === undefined ? undefined : <Typography variant="caption">{hint}</Typography>}
    </View>
  </Pressable>
);

type StepProps = {
  readonly workout: PlannedWorkout;
  readonly onBack: () => void;
  readonly onClose: () => void;
};

const MenuStep = ({
  workout,
  onStep,
  onClose,
}: {
  readonly workout: PlannedWorkout;
  readonly onStep: (step: Step) => void;
  readonly onClose: () => void;
}) => {
  const [updating, update] = useAtom(updatePlannedWorkout, { mode: "promiseExit" });
  const [adjusting, adjust] = useAtom(applyRecoveryAdjustment, { mode: "promiseExit" });
  const { status, settle } = useOutcome(onClose);
  const busy = updating.waiting || adjusting.waiting;

  const changeStatus = (next: PlannedWorkout["status"]) =>
    settle(
      update({
        id: workout.id,
        title: workout.title,
        exercises: workout.exercises.map((planned) => Struct.omit(planned, ["suggestedLoadKg"])),
        note: workout.note ?? undefined,
        status: next,
      }),
    );

  return (
    <TrainingSheet title={workout.title} onClose={onClose} testID={`${TEST_ID}-sheet`}>
      <Typography variant="caption" numeric>
        {longDayLabel(workout.day)}
      </Typography>
      <Card className="gap-1 py-3">
        {workout.status === "planned" ? (
          <>
            <ActionRow
              icon="calendar"
              label={m.training_day_actions_move()}
              onPress={() => onStep("move")}
              testID={`${TEST_ID}-move`}
            />
            <ActionRow
              icon="edit"
              label={m.training_day_actions_edit()}
              onPress={() => onStep("edit")}
              testID={`${TEST_ID}-edit`}
            />
            {workout.adjustedForRecovery ? undefined : (
              <ActionRow
                icon="down"
                label={m.training_day_actions_lighter()}
                hint={m.training_day_actions_lighter_hint()}
                disabled={busy}
                onPress={() => void settle(adjust(workout.id))}
                testID={`${TEST_ID}-lighter`}
              />
            )}
            <ActionRow
              icon="forward"
              label={m.training_day_actions_skip()}
              disabled={busy}
              onPress={() => void changeStatus("skipped")}
              testID={`${TEST_ID}-skip`}
            />
          </>
        ) : undefined}
        {workout.status === "skipped" ? (
          <ActionRow
            icon="refresh"
            label={m.training_day_actions_restore()}
            disabled={busy}
            onPress={() => void changeStatus("planned")}
            testID={`${TEST_ID}-restore`}
          />
        ) : undefined}
        <ActionRow
          icon="trash"
          label={m.training_day_actions_remove()}
          onPress={() => onStep("remove")}
          testID={`${TEST_ID}-remove`}
        />
      </Card>
      <StatusLine status={status} testID={`${TEST_ID}-notice`} />
    </TrainingSheet>
  );
};

const MoveStep = ({
  workout,
  today,
  onMoved,
  onBack,
  onClose,
}: StepProps & { readonly today: Day; readonly onMoved: (day: Day) => void }) => {
  const [moving, move] = useAtom(reschedulePlannedWorkout, { mode: "promiseExit" });
  const [day, setDay] = useState(workout.day);
  const [scope, setScope] = useState<RecurrenceScope>("single");
  const { status, settle } = useOutcome(() => onMoved(day));

  return (
    <TrainingSheet
      title={m.training_day_actions_move()}
      onClose={onClose}
      footer={
        <StepFooter
          status={status}
          label={m.training_day_actions_move_save()}
          disabled={moving.waiting || day === workout.day}
          onSubmit={() => void settle(move({ id: workout.id, day, scope }))}
          onBack={onBack}
        />
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Card>
        <Typography variant="label">{workout.title}</Typography>
        <DayField
          day={day}
          earliest={today}
          today={today}
          onChange={setDay}
          testID={`${TEST_ID}-day`}
        />
      </Card>
      <ScopeField workout={workout} scope={scope} onChange={setScope} />
    </TrainingSheet>
  );
};

const EditStep = ({
  workout,
  catalog,
  onBack,
  onClose,
}: StepProps & { readonly catalog: ReadonlyArray<Exercise> }) => {
  const [saving, save] = useAtom(updatePlannedWorkout, { mode: "promiseExit" });
  const [title, setTitle] = useState<string>(workout.title);

  const [plans, setPlans] = useState(() =>
    plansOf(
      workout.exercises.map((planned) => Struct.omit(planned, ["suggestedLoadKg"])),
      catalog,
    ),
  );

  const [scope, setScope] = useState<RecurrenceScope>("single");
  const { status, refuse, settle } = useOutcome(onClose);

  const submit = async () => {
    const workoutTitle = decodeTitle(title.trim());
    const exercises = targetsOf(plans);

    if (Option.isNone(workoutTitle) || plans.length === 0) {
      refuse(m.training_workout_invalid());

      return;
    }

    if (Option.isNone(exercises)) {
      refuse(m.training_plan_load_invalid());

      return;
    }

    await settle(
      save({
        id: workout.id,
        title: workoutTitle.value,
        exercises: exercises.value,
        note: workout.note ?? undefined,
        scope,
      }),
    );
  };

  return (
    <TrainingSheet
      title={m.training_day_actions_edit_title()}
      onClose={onClose}
      footer={
        <StepFooter
          status={status}
          label={m.training_day_actions_save()}
          disabled={saving.waiting}
          onSubmit={() => void submit()}
          onBack={onBack}
        >
          <WatchPreview plans={plans} testID={`${TEST_ID}-watch`} />
        </StepFooter>
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Card>
        <Typography variant="label">{m.training_workout_title()}</Typography>
        <Field
          label={m.training_workout_title()}
          value={title}
          onChange={setTitle}
          placeholder={m.training_workout_title()}
          testID={`${TEST_ID}-title`}
        />
      </Card>
      <ScopeField workout={workout} scope={scope} onChange={setScope} />
      <ExercisePlanEditor plans={plans} onChange={setPlans} testID={TEST_ID} />
    </TrainingSheet>
  );
};

const RemoveStep = ({ workout, onBack, onClose }: StepProps) => {
  const [removing, remove] = useAtom(removePlannedWorkout, { mode: "promiseExit" });
  const [scope, setScope] = useState<RecurrenceScope>("single");
  const { status, settle } = useOutcome(onClose);

  return (
    <TrainingSheet
      title={m.training_day_actions_remove_title()}
      onClose={onClose}
      footer={
        <StepFooter
          status={status}
          label={m.training_template_remove_yes()}
          disabled={removing.waiting}
          onSubmit={() => void settle(remove({ id: workout.id, scope }))}
          onBack={onBack}
        />
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Card>
        <Typography variant="label">{workout.title}</Typography>
        <Typography variant="caption" numeric>
          {longDayLabel(workout.day)}
        </Typography>
      </Card>
      <ScopeField workout={workout} scope={scope} onChange={setScope} />
    </TrainingSheet>
  );
};

type DayActionsProps = {
  readonly workout: PlannedWorkout;
  readonly today: Day;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onMoved: (day: Day) => void;
  readonly onClose: () => void;
};

const DayActions = ({ workout, today, catalog, onMoved, onClose }: DayActionsProps) => {
  const [step, setStep] = useState<Step>("menu");
  const props = { workout, onBack: () => setStep("menu"), onClose };

  const steps: Record<Step, () => ReactNode> = {
    menu: () => <MenuStep workout={workout} onStep={setStep} onClose={onClose} />,
    move: () => <MoveStep {...props} today={today} onMoved={onMoved} />,
    edit: () => <EditStep {...props} catalog={catalog} />,
    remove: () => <RemoveStep {...props} />,
  };

  return steps[step]();
};

export const DayActionsSheet = ({
  workout,
  ...actions
}: Omit<DayActionsProps, "workout"> & { readonly workout: PlannedWorkout | undefined }) => (
  <SheetModal open={workout !== undefined} onClose={actions.onClose}>
    {workout === undefined ? undefined : <DayActions {...actions} workout={workout} />}
  </SheetModal>
);
