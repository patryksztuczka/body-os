import type { Exercise } from "@body-os/domain/training/exercise";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { CreateExerciseSheet } from "./create-exercise-sheet.tsx";
import { ExerciseListSheet } from "./exercise-list-sheet.tsx";

type PickerProps = {
  readonly title?: string;
  readonly multiple: boolean;
  readonly onPick: (exercises: ReadonlyArray<Exercise>) => void;
  readonly onClose: () => void;
};

const Picker = ({
  multiple,
  title = multiple ? m.training_picker_title_many() : m.training_picker_title(),
  onPick,
  onClose,
}: PickerProps) => {
  const haptics = useHaptics();
  const [picked, setPicked] = useState<ReadonlyArray<Exercise>>([]);
  const [creating, setCreating] = useState(false);

  const pick = (exercise: Exercise) => {
    haptics.selection();

    if (!multiple) {
      onPick([exercise]);

      return;
    }

    setPicked((current) =>
      current.some(({ id }) => id === exercise.id)
        ? current.filter(({ id }) => id !== exercise.id)
        : [...current, exercise],
    );
  };

  const many = multiple
    ? {
        picked: new Set(picked.map(({ id }) => id)),
        footer: (
          <PrimaryButton
            label={m.training_picker_add({ count: picked.length })}
            onPress={() => onPick(picked)}
            disabled={picked.length === 0}
            testID="training-picker-add"
          />
        ),
      }
    : undefined;

  return (
    <>
      <ExerciseListSheet
        title={title}
        onClose={onClose}
        onPress={pick}
        {...many}
        action={
          <View className="flex-row">
            <QuietButton
              label={m.training_exercise_new()}
              onPress={() => setCreating(true)}
              testID="training-picker-new"
            />
          </View>
        }
        testID="training-picker"
      />
      <CreateExerciseSheet
        open={creating}
        onCreated={(exercise) => {
          setCreating(false);
          pick(exercise);
        }}
        onClose={() => setCreating(false)}
      />
    </>
  );
};

export const ExercisePickerSheet = ({
  open,
  ...picker
}: PickerProps & { readonly open: boolean }) => (
  <SheetModal open={open} onClose={picker.onClose}>
    <Picker {...picker} />
  </SheetModal>
);
