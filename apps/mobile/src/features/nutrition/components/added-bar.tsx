import type { FoodEntry } from "@body-os/domain/nutrition/food-entry";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { addedCalories, addedNames } from "../add-food-session.ts";
import { formatWhole } from "../food-day-view.ts";

const styles = StyleSheet.create({
  bar: { boxShadow: "0 18px 30px -16px rgba(20, 26, 74, 0.7)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

type AddedBarProps = {
  readonly added: ReadonlyArray<FoodEntry>;
  readonly undoing: boolean;
  readonly bottom: number;
  readonly onUndo: () => void;
  readonly onDone: () => void;
};

export const AddedBar = ({ added, undoing, bottom, onUndo, onDone }: AddedBarProps) =>
  added.length === 0 ? undefined : (
    <View
      className="absolute right-4 left-4 flex-row items-center gap-3 rounded-full bg-ink-primary py-2.5 pr-2.5 pl-[18px]"
      style={[styles.bar, { bottom }]}
      accessibilityLiveRegion="polite"
      testID="food-added-bar"
    >
      <View className="flex-1 gap-px">
        <View className="flex-row" testID="food-added-summary">
          <Text
            className="shrink font-sans-semibold text-[14px] leading-[19px] text-ink-on-haze"
            numberOfLines={1}
          >
            {m.food_added({ names: addedNames(added) })}
          </Text>
          <Text
            className="font-sans-semibold text-[14px] leading-[19px] text-ink-on-haze"
            style={styles.numeric}
          >
            {m.food_added_kcal({ kcal: formatWhole(addedCalories(added)) })}
          </Text>
        </View>
        <Pressable
          className="self-start active:opacity-70 disabled:opacity-50"
          onPress={onUndo}
          disabled={undoing}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ disabled: undoing }}
          testID="food-added-undo"
        >
          <Text className="font-sans-medium text-[12px] leading-4 text-[#a9b3e8]">
            {m.food_added_undo()}
          </Text>
        </Pressable>
      </View>
      <Pressable
        className="h-10 items-center justify-center rounded-full bg-surface-card px-5 active:opacity-80"
        onPress={onDone}
        accessibilityRole="button"
        testID="food-added-done"
      >
        <Text className="font-sans-semibold text-[14px] leading-[18px] text-ink-primary">
          {m.food_added_done()}
        </Text>
      </Pressable>
    </View>
  );
