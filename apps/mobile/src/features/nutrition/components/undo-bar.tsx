import type { FoodEntryDeletion } from "@body-os/client-runtime/nutrition";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";

const styles = StyleSheet.create({
  bar: { boxShadow: "0 18px 34px -16px rgba(14, 19, 48, 0.7)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

type UndoBarProps = {
  readonly deletion: FoodEntryDeletion | undefined;
  readonly onUndo: (deletion: FoodEntryDeletion) => void;
};

export const UndoBar = ({ deletion, onUndo }: UndoBarProps) => {
  const insets = useSafeAreaInsets();

  return deletion === undefined ? undefined : (
    <View
      className="absolute right-5 left-5 flex-row items-center gap-3 rounded-[26px] bg-ink-primary py-3 pr-3 pl-5"
      style={[styles.bar, { bottom: Math.max(insets.bottom, 16) }]}
      accessibilityLiveRegion="polite"
      testID="food-undo-bar"
    >
      <View className="flex-1 gap-0.5">
        <Text
          className="font-sans-semibold text-[15px] leading-5 text-ink-on-haze"
          numberOfLines={1}
        >
          {m.food_deleted({ name: deletion.entry.name })}
        </Text>
        <Text className="font-sans text-[13px] leading-[17px] text-white/70" style={styles.numeric}>
          {m.food_deleted_detail({
            kcal: formatWhole(deletion.entry.intake.calories),
            seconds: deletion.secondsLeft,
          })}
        </Text>
      </View>
      <Pressable
        className="h-11 items-center justify-center rounded-full bg-surface-card px-5 active:opacity-80"
        onPress={() => onUndo(deletion)}
        accessibilityRole="button"
        testID="food-undo"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.food_undo()}
        </Text>
      </Pressable>
    </View>
  );
};
