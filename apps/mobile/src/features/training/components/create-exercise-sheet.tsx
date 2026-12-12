import { createExercise } from "@body-os/client-runtime/training";
import { ExerciseName, MUSCLE_GROUPS } from "@body-os/domain/training/exercise";
import type { Equipment, Exercise, MuscleGroup } from "@body-os/domain/training/exercise";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { equipmentLabel, muscleGroupLabel } from "../labels.ts";
import { Chip, Field, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { EQUIPMENT } from "./exercise-browser.tsx";
import { GarminExerciseSheet } from "./garmin-exercise-sheet.tsx";
import { failureReason } from "./training-failure.ts";
import { TrainingSheet } from "./training-sheet.tsx";

type ExercisePrefill = Pick<
  Exercise,
  "name" | "primaryMuscleGroup" | "secondaryMuscleGroups" | "equipment"
>;

type CreateExerciseProps = {
  readonly prefill?: ExercisePrefill;
  readonly onCreated: (exercise: Exercise) => void;
  readonly onClose: () => void;
};

const decodeName = Schema.decodeOption(ExerciseName);

const garminFieldsOf = (equivalent: Exercise | undefined) =>
  equivalent === undefined ||
  equivalent.garminCategory === null ||
  equivalent.garminExerciseName === null
    ? {}
    : {
        garminCategory: equivalent.garminCategory,
        garminExerciseName: equivalent.garminExerciseName,
      };

const CreateExerciseForm = ({ prefill, onCreated, onClose }: CreateExerciseProps) => {
  const haptics = useHaptics();
  const [saving, save] = useAtom(createExercise, { mode: "promiseExit" });
  const [name, setName] = useState<string>(prefill?.name ?? "");
  const [primary, setPrimary] = useState<MuscleGroup | undefined>(prefill?.primaryMuscleGroup);

  const [secondary, setSecondary] = useState<ReadonlyArray<MuscleGroup>>(
    prefill?.secondaryMuscleGroups ?? [],
  );

  const [equipment, setEquipment] = useState<Equipment | undefined>(
    prefill?.equipment ?? undefined,
  );

  const [equivalent, setEquivalent] = useState<Exercise | undefined>(undefined);
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState<Status | undefined>(undefined);

  const refuse = (text: string) => {
    haptics.failure();
    setStatus({ tone: "alert", text });
  };

  const submit = async () => {
    const exerciseName = decodeName(name.trim());

    if (Option.isNone(exerciseName) || primary === undefined) {
      refuse(m.training_exercise_invalid());

      return;
    }

    setStatus(undefined);

    const exit = await save({
      name: exerciseName.value,
      primaryMuscleGroup: primary,
      secondaryMuscleGroups: secondary,
      equipment,
      ...garminFieldsOf(equivalent),
    });

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onCreated(exit.value);
  };

  return (
    <TrainingSheet
      title={m.training_exercise_new()}
      onClose={onClose}
      footer={
        <>
          <StatusLine status={status} testID="training-exercise-new-status" />
          <PrimaryButton
            label={saving.waiting ? m.training_template_saving() : m.training_exercise_save()}
            onPress={() => void submit()}
            disabled={saving.waiting}
            testID="training-exercise-new-save"
          />
        </>
      }
      testID="training-exercise-new"
    >
      <Card>
        <Typography variant="label">{m.training_exercise_name()}</Typography>
        <Field
          label={m.training_exercise_name()}
          value={name}
          onChange={setName}
          placeholder={m.training_exercise_name_placeholder()}
          testID="training-exercise-new-name"
        />
      </Card>
      <Card>
        <Typography variant="label">{m.training_exercise_primary()}</Typography>
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
          {MUSCLE_GROUPS.map((group) => (
            <Chip
              key={group}
              label={muscleGroupLabel(group)}
              picked={primary === group}
              onPress={() => {
                setPrimary(group);
                setSecondary((current) => current.filter((other) => other !== group));
              }}
              testID={`training-exercise-new-primary-${group}`}
            />
          ))}
        </View>
      </Card>
      <Card>
        <Typography variant="label">{m.training_exercise_secondary()}</Typography>
        <View className="flex-row flex-wrap gap-2">
          {MUSCLE_GROUPS.filter((group) => group !== primary).map((group) => {
            const picked = secondary.includes(group);

            return (
              <Chip
                key={group}
                label={muscleGroupLabel(group)}
                picked={picked}
                onPress={() =>
                  setSecondary((current) =>
                    picked ? current.filter((other) => other !== group) : [...current, group],
                  )
                }
                role="checkbox"
                testID={`training-exercise-new-secondary-${group}`}
              />
            );
          })}
        </View>
      </Card>
      <Card>
        <Typography variant="label">{m.training_exercises_filter_equipment()}</Typography>
        <View className="flex-row flex-wrap gap-2">
          {EQUIPMENT.map((kind) => {
            const picked = equipment === kind;

            return (
              <Chip
                key={kind}
                label={equipmentLabel(kind)}
                picked={picked}
                onPress={() => setEquipment(picked ? undefined : kind)}
                role="checkbox"
                testID={`training-exercise-new-equipment-${kind}`}
              />
            );
          })}
        </View>
      </Card>
      <Card>
        <View className="gap-0.5">
          <Typography variant="label">{m.training_exercise_equivalent()}</Typography>
          <Typography variant="caption" testID="training-exercise-new-garmin-name">
            {equivalent?.name ?? m.training_exercise_equivalent_hint()}
          </Typography>
        </View>
        <View className="flex-row gap-2">
          <QuietButton
            label={
              equivalent === undefined
                ? m.training_exercise_equivalent_pick()
                : m.training_mapping_change()
            }
            onPress={() => setPicking(true)}
            testID="training-exercise-new-garmin"
          />
          {equivalent === undefined ? undefined : (
            <QuietButton
              label={m.training_exercise_equivalent_clear()}
              onPress={() => setEquivalent(undefined)}
              testID="training-exercise-new-garmin-clear"
            />
          )}
        </View>
      </Card>
      <GarminExerciseSheet
        open={picking}
        onPick={(exercise) => {
          haptics.selection();
          setEquivalent(exercise);
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </TrainingSheet>
  );
};

export const CreateExerciseSheet = ({
  open,
  ...form
}: CreateExerciseProps & { readonly open: boolean }) => (
  <SheetModal open={open} onClose={form.onClose}>
    <CreateExerciseForm {...form} />
  </SheetModal>
);
