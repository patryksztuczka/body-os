import { createPlannedWorkout } from "@body-os/client-runtime/training";
import type { Day } from "@body-os/domain/telemetry/day";
import type { Exercise } from "@body-os/domain/training/exercise";
import { NewPlannedWorkout, WorkoutTitle } from "@body-os/domain/training/planned-workout";
import type { RecurrencePattern } from "@body-os/domain/training/planned-workout";
import type { Template } from "@body-os/domain/training/template";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { shiftDay } from "../calendar.ts";
import { plansOf, targetsOf } from "../workout-plan.ts";
import type { ExercisePlan } from "../workout-plan.ts";
import { Chip, Field, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { DayField } from "./day-field.tsx";
import { ExercisePlanEditor } from "./exercise-plan-editor.tsx";
import { failureReason } from "./training-failure.ts";
import { TrainingSheet } from "./training-sheet.tsx";
import { WatchPreview } from "./watch-preview.tsx";

const TEST_ID = "training-plan";

const DAYS_PER_WEEK = 7;

const REPEAT_WEEKS = [4, 8, 12] as const;

const PATTERNS: ReadonlyArray<{
  readonly key: "never" | RecurrencePattern;
  readonly pattern: Option.Option<RecurrencePattern>;
  readonly label: () => string;
}> = [
  { key: "never", pattern: Option.none(), label: m.training_repeat_never },
  { key: "weekly", pattern: Option.some("weekly"), label: m.training_repeat_weekly },
  { key: "biweekly", pattern: Option.some("biweekly"), label: m.training_repeat_biweekly },
];

const decodeTitle = Schema.decodeOption(WorkoutTitle);

const isPlannable = Schema.is(NewPlannedWorkout);

type Source = "template" | "scratch";

type PlanWorkoutProps = {
  readonly day: Day;
  readonly today: Day;
  readonly template: Option.Option<Template>;
  readonly templates: ReadonlyArray<Template>;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onPlanned: (day: Day) => void;
  readonly onClose: () => void;
};

const PlanWorkoutForm = ({
  day: initialDay,
  today,
  template: initialTemplate,
  templates,
  catalog,
  onPlanned,
  onClose,
}: PlanWorkoutProps) => {
  const haptics = useHaptics();
  const [planning, plan] = useAtom(createPlannedWorkout, { mode: "promiseExit" });
  const [day, setDay] = useState(initialDay);
  const [source, setSource] = useState<Source>(templates.length === 0 ? "scratch" : "template");
  const [template, setTemplate] = useState(initialTemplate);

  const [title, setTitle] = useState<string>(
    Option.match(initialTemplate, { onNone: () => "", onSome: ({ name }) => name }),
  );

  const [plans, setPlans] = useState<ReadonlyArray<ExercisePlan>>(() =>
    Option.match(initialTemplate, {
      onNone: () => [],
      onSome: ({ exercises }) => plansOf(exercises, catalog),
    }),
  );

  const [pattern, setPattern] = useState<Option.Option<RecurrencePattern>>(Option.none());

  const [repeatWeeks, setRepeatWeeks] = useState<Option.Option<number>>(
    Option.some(REPEAT_WEEKS[1]),
  );

  const [pickedUntil, setPickedUntil] = useState(initialDay);
  const [status, setStatus] = useState<Status | undefined>(undefined);

  const until = Option.match(repeatWeeks, {
    onNone: () => (pickedUntil < day ? day : pickedUntil),
    onSome: (weeks) => shiftDay(day, (weeks - 1) * DAYS_PER_WEEK),
  });

  const pickTemplate = (picked: Template) => {
    setTemplate(Option.some(picked));
    setTitle(picked.name);
    setPlans(plansOf(picked.exercises, catalog));
  };

  const pickScratch = () => {
    if (source === "scratch") return;

    setSource("scratch");
    setTemplate(Option.none());
    setTitle("");
    setPlans([]);
  };

  const refuse = (text: string) => {
    haptics.failure();
    setStatus({ tone: "alert", text });
  };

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

    const workout = {
      day,
      title: workoutTitle.value,
      templateId: Option.getOrUndefined(Option.map(template, ({ id }) => id)),
      exercises: exercises.value,
    };

    const planned = Option.liftPredicate(
      {
        ...workout,
        ...Option.match(pattern, {
          onNone: () => ({}),
          onSome: (picked) => ({ repeat: { pattern: picked, until } }),
        }),
      },
      isPlannable,
    );

    if (Option.isNone(planned)) {
      refuse(m.training_repeat_until_invalid());

      return;
    }

    setStatus(undefined);

    const exit = await plan(planned.value);

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onPlanned(day);
  };

  return (
    <TrainingSheet
      title={m.training_plan_title()}
      onClose={onClose}
      footer={
        <>
          <WatchPreview plans={plans} testID={`${TEST_ID}-watch`} />
          <StatusLine status={status} testID={`${TEST_ID}-notice`} />
          <PrimaryButton
            label={planning.waiting ? m.training_template_saving() : m.training_plan_save()}
            onPress={() => void submit()}
            disabled={planning.waiting}
            testID={`${TEST_ID}-save`}
          />
        </>
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Card>
        <Typography variant="label">{m.training_plan_day()}</Typography>
        <DayField
          day={day}
          earliest={today}
          today={today}
          onChange={setDay}
          testID={`${TEST_ID}-day`}
        />
      </Card>
      <Card>
        <View className="flex-row gap-2" accessibilityRole="radiogroup">
          <Chip
            label={m.training_plan_from_template()}
            picked={source === "template"}
            onPress={() => setSource("template")}
            testID={`${TEST_ID}-from-template`}
          />
          <Chip
            label={m.training_plan_from_scratch()}
            picked={source === "scratch"}
            onPress={pickScratch}
            testID={`${TEST_ID}-from-scratch`}
          />
        </View>
        {source === "template" ? (
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {templates.length === 0 ? (
              <Typography variant="caption">{m.training_plan_no_templates()}</Typography>
            ) : undefined}
            {templates.map((candidate) => (
              <Chip
                key={candidate.id}
                label={candidate.name}
                picked={Option.exists(template, ({ id }) => id === candidate.id)}
                onPress={() => pickTemplate(candidate)}
                testID={`${TEST_ID}-template-${candidate.id}`}
              />
            ))}
          </View>
        ) : undefined}
        <Field
          label={m.training_workout_title()}
          value={title}
          onChange={setTitle}
          placeholder={m.training_workout_title()}
          testID={`${TEST_ID}-title`}
        />
      </Card>
      <ExercisePlanEditor plans={plans} onChange={setPlans} testID={TEST_ID} />
      <Card>
        <Typography variant="label">{m.training_repeat()}</Typography>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {PATTERNS.map((choice) => (
            <Chip
              key={choice.key}
              label={choice.label()}
              picked={Option.getOrElse(pattern, () => "never" as const) === choice.key}
              onPress={() => setPattern(choice.pattern)}
              testID={`${TEST_ID}-repeat-${choice.key}`}
            />
          ))}
        </View>
        {Option.isNone(pattern) ? undefined : (
          <View className="gap-2" testID={`${TEST_ID}-until-options`}>
            <Typography variant="body">{m.training_repeat_until()}</Typography>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
              {REPEAT_WEEKS.map((weeks) => (
                <Chip
                  key={weeks}
                  label={m.training_repeat_weeks({ weeks })}
                  picked={Option.contains(repeatWeeks, weeks)}
                  onPress={() => setRepeatWeeks(Option.some(weeks))}
                  testID={`${TEST_ID}-until-${weeks}`}
                />
              ))}
            </View>
            <DayField
              day={until}
              earliest={day}
              onChange={(last) => {
                setRepeatWeeks(Option.none());
                setPickedUntil(last);
              }}
              testID={`${TEST_ID}-until`}
            />
          </View>
        )}
      </Card>
    </TrainingSheet>
  );
};

export const PlanWorkoutSheet = ({
  open,
  ...form
}: PlanWorkoutProps & { readonly open: boolean }) => (
  <SheetModal open={open} onClose={form.onClose}>
    <PlanWorkoutForm {...form} />
  </SheetModal>
);
