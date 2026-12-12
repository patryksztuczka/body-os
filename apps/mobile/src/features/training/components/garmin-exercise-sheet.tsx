import type { Exercise } from "@body-os/domain/training/exercise";

import { m } from "../../../paraglide/messages.js";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { isOnWatch } from "../workout-plan.ts";
import { ExerciseListSheet } from "./exercise-list-sheet.tsx";

const isGarminExercise = (exercise: Exercise) => exercise.builtIn && isOnWatch(exercise);

type GarminExerciseSheetProps = {
  readonly open: boolean;
  readonly onPick: (exercise: Exercise) => void;
  readonly onClose: () => void;
};

export const GarminExerciseSheet = ({ open, onPick, onClose }: GarminExerciseSheetProps) => (
  <SheetModal open={open} onClose={onClose}>
    <ExerciseListSheet
      title={m.training_garmin_picker_title()}
      onClose={onClose}
      onPress={onPick}
      shows={isGarminExercise}
      hasTabs={false}
      testID="training-garmin-picker"
    />
  </SheetModal>
);
