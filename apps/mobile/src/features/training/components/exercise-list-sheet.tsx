import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import { useState } from "react";
import type { ReactNode } from "react";
import { FlatList, KeyboardAvoidingView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { StatusLine } from "./controls.tsx";
import {
  ExerciseFilters,
  ExerciseListEmpty,
  ExerciseRow,
  ExerciseSearchField,
  ExerciseTabs,
  useExerciseBrowser,
} from "./exercise-browser.tsx";

const MIN_BOTTOM = 20;

type ExerciseListSheetProps = {
  readonly title: string;
  readonly onClose: () => void;
  readonly onPress: (exercise: Exercise) => void;
  readonly picked?: ReadonlySet<ExerciseId>;
  readonly shows?: (exercise: Exercise) => boolean;
  readonly hasTabs?: boolean;
  readonly action?: ReactNode;
  readonly footer?: ReactNode;
  readonly testID: string;
};

export const ExerciseListSheet = ({
  title,
  onClose,
  onPress,
  picked,
  shows = () => true,
  hasTabs = true,
  action,
  footer,
  testID,
}: ExerciseListSheetProps) => {
  const insets = useSafeAreaInsets();
  const browser = useExerciseBrowser();
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const bottom = Math.max(insets.bottom, MIN_BOTTOM);

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-surface-card"
      behavior="padding"
      testID={`${testID}-sheet`}
    >
      <View className="gap-3 bg-surface-quiet px-5 pt-2.5 pb-3">
        <SheetHeader
          title={title}
          closeLabel={m.training_close()}
          onClose={onClose}
          closeTestID={`${testID}-close`}
        />
        <ExerciseSearchField browser={browser} surface="card" testID={testID} />
        {hasTabs ? <ExerciseTabs browser={browser} surface="card" testID={testID} /> : undefined}
      </View>
      <FlatList
        className="flex-1"
        contentContainerClassName="px-5 pt-3"
        contentContainerStyle={{ paddingBottom: bottom }}
        data={browser.found?.filter(shows) ?? []}
        extraData={picked}
        keyExtractor={(exercise) => exercise.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={browser.showMore}
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            <ExerciseFilters browser={browser} surface="quiet" testID={testID} />
            {action}
            {failure === undefined ? undefined : (
              <StatusLine status={{ tone: "alert", text: failure }} testID={`${testID}-failure`} />
            )}
          </View>
        }
        ListEmptyComponent={<ExerciseListEmpty browser={browser} testID={testID} />}
        renderItem={({ item }) => (
          <ExerciseRow
            exercise={item}
            onPress={onPress}
            {...(picked === undefined ? undefined : { picked: picked.has(item.id) })}
            onFavouriteFailure={setFailure}
            testID={testID}
          />
        )}
        testID={testID}
      />
      {footer === undefined ? undefined : (
        <View
          className="border-t border-surface-divider bg-surface-card px-5 pt-3"
          style={{ paddingBottom: bottom }}
        >
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
};
