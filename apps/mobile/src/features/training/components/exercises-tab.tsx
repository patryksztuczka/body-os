import type { Exercise } from "@body-os/domain/training/exercise";
import { useState } from "react";
import { FlatList, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { StatusLine } from "./controls.tsx";
import { CreateExerciseSheet } from "./create-exercise-sheet.tsx";
import {
  ExerciseFilters,
  ExerciseListEmpty,
  ExerciseRow,
  ExerciseSearchField,
  ExerciseTabs,
  useExerciseBrowser,
} from "./exercise-browser.tsx";

const TEST_ID = "training-catalog";

type ExercisesTabProps = {
  readonly onOpenExercise: (exercise: Exercise) => void;
};

export const ExercisesTab = ({ onOpenExercise }: ExercisesTabProps) => {
  const browser = useExerciseBrowser();
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  return (
    <View className="gap-3 rounded-[30px] bg-surface-card p-5" testID="training-exercises">
      <View className="flex-row items-center gap-3">
        <Typography variant="title" className="flex-1">
          {m.training_catalog_title()}
        </Typography>
        <QuietButton
          label={m.training_exercise_new_short()}
          onPress={() => setCreating(true)}
          testID="training-catalog-new"
        />
      </View>
      <ExerciseSearchField browser={browser} surface="quiet" testID={TEST_ID} />
      <ExerciseTabs browser={browser} surface="quiet" testID={TEST_ID} />
      <ExerciseFilters browser={browser} surface="quiet" testID={TEST_ID} />
      {failure === undefined ? undefined : (
        <StatusLine status={{ tone: "alert", text: failure }} testID={`${TEST_ID}-failure`} />
      )}
      <FlatList
        data={browser.found ?? []}
        keyExtractor={(exercise) => exercise.id}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={false}
        ListEmptyComponent={<ExerciseListEmpty browser={browser} testID={TEST_ID} />}
        renderItem={({ item }) => (
          <ExerciseRow
            exercise={item}
            onPress={onOpenExercise}
            onFavouriteFailure={setFailure}
            testID={TEST_ID}
          />
        )}
        testID={TEST_ID}
      />
      {browser.hasMore ? (
        <QuietButton
          label={m.training_exercises_more()}
          onPress={browser.showMore}
          testID={`${TEST_ID}-more`}
        />
      ) : undefined}
      <CreateExerciseSheet
        open={creating}
        onCreated={(exercise) => {
          setCreating(false);
          onOpenExercise(exercise);
        }}
        onClose={() => setCreating(false)}
      />
    </View>
  );
};
