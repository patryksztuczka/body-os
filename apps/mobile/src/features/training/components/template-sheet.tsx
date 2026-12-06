import { createTemplate } from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import { MAX_TARGET_SETS, TemplateName } from "@body-os/domain/training/template";
import type { TemplateExercise } from "@body-os/domain/training/template";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema } from "effect";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { ExerciseCatalogList } from "./exercise-catalog-list.tsx";
import { failureReason } from "./training-failure.ts";

const DEFAULT_TARGET = {
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 12,
  targetRir: 2,
} as const;

type PlannedExercise = { readonly exercise: Exercise; readonly targetSets: number };

const Stepper = ({
  label,
  onPress,
  disabled,
  accessibilityLabel,
  testID,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly accessibilityLabel: string;
  readonly testID: string;
}) => (
  <Pressable
    className="size-9 items-center justify-center rounded-full bg-surface-quiet active:opacity-70 disabled:opacity-40"
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Text className="font-sans-medium text-[18px] leading-6 text-ink-primary">{label}</Text>
  </Pressable>
);

const PlannedRow = ({
  planned,
  onChangeSets,
}: {
  readonly planned: PlannedExercise;
  readonly onChangeSets: (targetSets: number) => void;
}) => {
  const { exercise, targetSets } = planned;

  return (
    <View
      className="flex-row items-center gap-3"
      testID={`training-template-planned-${exercise.id}`}
    >
      <View className="flex-1">
        <Typography variant="label">{exercise.name}</Typography>
        <Typography variant="caption" numeric>
          {m.training_template_target({
            sets: targetSets,
            min: DEFAULT_TARGET.targetRepsMin,
            max: DEFAULT_TARGET.targetRepsMax,
            rir: DEFAULT_TARGET.targetRir,
          })}
        </Typography>
      </View>
      <Stepper
        label="−"
        onPress={() => onChangeSets(targetSets - 1)}
        disabled={false}
        accessibilityLabel={m.training_template_sets_less({ name: exercise.name })}
        testID={`training-template-sets-less-${exercise.id}`}
      />
      <Stepper
        label="+"
        onPress={() => onChangeSets(targetSets + 1)}
        disabled={targetSets >= MAX_TARGET_SETS}
        accessibilityLabel={m.training_template_sets_more({ name: exercise.name })}
        testID={`training-template-sets-more-${exercise.id}`}
      />
    </View>
  );
};

const templateExerciseOf = ({ exercise, targetSets }: PlannedExercise): TemplateExercise => ({
  exerciseId: exercise.id,
  targetSets,
  targetRepsMin: DEFAULT_TARGET.targetRepsMin,
  targetRepsMax: DEFAULT_TARGET.targetRepsMax,
  targetRir: DEFAULT_TARGET.targetRir,
});

const TemplateForm = ({
  catalog,
  onClose,
}: {
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onClose: () => void;
}) => {
  const [name, setName] = useState("");
  const [planned, setPlanned] = useState<ReadonlyArray<PlannedExercise>>([]);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [saving, save] = useAtom(createTemplate, { mode: "promiseExit" });
  const haptics = useHaptics();

  const pick = (exercise: Exercise) => {
    haptics.selection();
    setPlanned((current) =>
      current.some((entry) => entry.exercise.id === exercise.id)
        ? current.filter((entry) => entry.exercise.id !== exercise.id)
        : [...current, { exercise, targetSets: DEFAULT_TARGET.targetSets }],
    );
  };

  const changeSets = (exercise: Exercise, targetSets: number) =>
    setPlanned((current) =>
      targetSets < 1
        ? current.filter((entry) => entry.exercise.id !== exercise.id)
        : current.map((entry) =>
            entry.exercise.id === exercise.id ? { ...entry, targetSets } : entry,
          ),
    );

  const submit = async () => {
    const templateName = Schema.decodeOption(TemplateName)(name.trim());

    if (Option.isNone(templateName) || planned.length === 0) {
      haptics.failure();
      setNotice(m.training_template_invalid());

      return;
    }

    setNotice(undefined);

    const exit = await save({
      name: templateName.value,
      exercises: planned.map(templateExerciseOf),
    });

    if (Exit.isSuccess(exit)) {
      haptics.success();
      onClose();

      return;
    }

    haptics.failure();
    setNotice(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-quiet" behavior="padding">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-4 p-5 pb-12"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="training-template-sheet"
      >
        <View className="flex-row items-start gap-4">
          <Typography variant="title" accessibilityRole="header" className="flex-1">
            {m.training_template_sheet_title()}
          </Typography>
          <QuietButton
            label={m.training_close()}
            onPress={onClose}
            testID="training-template-close"
          />
        </View>
        <Card>
          <Typography variant="label">{m.training_template_name()}</Typography>
          <TextInput
            className="rounded-[14px] bg-surface-quiet px-4 py-3 font-sans text-[15px] leading-5 text-ink-primary"
            placeholderTextColorClassName="accent-ink-secondary"
            value={name}
            onChangeText={setName}
            placeholder={m.training_template_name_placeholder()}
            accessibilityLabel={m.training_template_name()}
            returnKeyType="done"
            testID="training-template-name"
          />
        </Card>
        <Card testID="training-template-planned">
          <Typography variant="label">{m.training_template_exercises()}</Typography>
          {planned.length === 0 ? (
            <Typography variant="caption">{m.training_template_exercises_empty()}</Typography>
          ) : (
            planned.map((entry) => (
              <PlannedRow
                key={entry.exercise.id}
                planned={entry}
                onChangeSets={(targetSets) => changeSets(entry.exercise, targetSets)}
              />
            ))
          )}
        </Card>
        {notice === undefined ? undefined : (
          <Typography
            variant="body"
            className="text-status-alert"
            testID="training-template-notice"
          >
            {notice}
          </Typography>
        )}
        <PrimaryButton
          label={saving.waiting ? m.training_template_saving() : m.training_template_save()}
          onPress={() => void submit()}
          disabled={saving.waiting}
          testID="training-template-save"
        />
        <Typography variant="label" className="pt-2">
          {m.training_catalog_title()}
        </Typography>
        <ExerciseCatalogList
          catalog={catalog}
          picked={planned.map((entry) => entry.exercise.id)}
          onPick={pick}
          testID="training-catalog"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

type TemplateSheetProps = {
  readonly catalog: ReadonlyArray<Exercise>;
  readonly open: boolean;
  readonly onClose: () => void;
};

export const TemplateSheet = ({ catalog, open, onClose }: TemplateSheetProps) => (
  <Modal
    visible={open}
    animationType="slide"
    presentationStyle="pageSheet"
    onRequestClose={onClose}
  >
    {open ? <TemplateForm catalog={catalog} onClose={onClose} /> : undefined}
  </Modal>
);
