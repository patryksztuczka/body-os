import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { cn } from "@body-os/ui/lib/utils";
import { Pressable, View } from "react-native";

import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { muscleGroupLabel } from "../labels.ts";

type ExerciseCatalogListProps = {
  readonly catalog: ReadonlyArray<Exercise>;
  readonly picked: ReadonlyArray<ExerciseId>;
  readonly onPick: (exercise: Exercise) => void;
  readonly testID: string;
};

export const ExerciseCatalogList = ({
  catalog,
  picked,
  onPick,
  testID,
}: ExerciseCatalogListProps) => (
  <View className="gap-1" testID={testID}>
    {catalog.map((exercise) => {
      const chosen = picked.includes(exercise.id);

      return (
        <Pressable
          key={exercise.id}
          className={cn(
            "min-h-12 flex-row items-center gap-3 rounded-[14px] px-3 py-2 active:opacity-80",
            chosen ? "bg-tint-soft" : "bg-surface-card",
          )}
          onPress={() => onPick(exercise)}
          accessibilityRole="checkbox"
          aria-checked={chosen}
          accessibilityLabel={exercise.name}
          testID={`${testID}-${exercise.id}`}
        >
          <View className="flex-1">
            <Typography variant="label">{exercise.name}</Typography>
            <Typography variant="caption">
              {muscleGroupLabel(exercise.primaryMuscleGroup)}
            </Typography>
          </View>
          <Icon
            name={chosen ? "check" : "plus"}
            color={chosen ? palette.tintPrimary : palette.inkSecondary}
            size={20}
          />
        </Pressable>
      );
    })}
  </View>
);
