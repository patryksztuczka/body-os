import type { FoodEntry, FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { intakeOf } from "@body-os/domain/nutrition/intake";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";

const ADDED_SHOWN = "4 seconds";

const styles = StyleSheet.create({
  bar: { boxShadow: "0 18px 30px -16px rgba(20, 26, 74, 0.7)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const shownFor = () => {
  const latest = Atom.make<FoodEntryId | undefined>(undefined);

  return { latest, expired: Atom.debounce(latest, ADDED_SHOWN) };
};

export const useLatestAdded = (added: ReadonlyArray<FoodEntry>): FoodEntry | undefined => {
  const [count, setCount] = useState(added.length);
  const [shown, setShown] = useState<FoodEntry | undefined>(undefined);
  const [atoms] = useState(shownFor);
  const setLatest = useAtomSet(atoms.latest);
  const expired = useAtomValue(atoms.expired);

  if (added.length !== count) {
    setCount(added.length);
    setShown(added.length > count ? added.at(-1) : undefined);
  }

  const shownId = shown?.id;

  useEffect(() => setLatest(shownId), [shownId, setLatest]);

  return shown !== undefined && expired !== shown.id ? shown : undefined;
};

type AddedBarProps = {
  readonly entry: FoodEntry | undefined;
  readonly undoing: boolean;
  readonly bottom: number;
  readonly onUndo: () => void;
};

export const AddedBar = ({ entry, undoing, bottom, onUndo }: AddedBarProps) =>
  entry === undefined ? undefined : (
    <View
      className="absolute right-4 left-4 flex-row items-center gap-3 rounded-full bg-ink-primary py-2.5 pr-2.5 pl-[18px]"
      style={[styles.bar, { bottom }]}
      accessibilityLiveRegion="polite"
      testID="food-added-bar"
    >
      <Text
        className="flex-1 font-sans-semibold text-[14px] leading-[19px] text-ink-on-haze"
        style={styles.numeric}
        numberOfLines={1}
        testID="food-added-summary"
      >
        {m.food_added({
          kcal: formatWhole(intakeOf(entry.amount, entry.nutritionValues).calories),
          name: entry.name,
        })}
      </Text>
      <Pressable
        className="h-10 items-center justify-center rounded-full bg-surface-card px-5 active:opacity-80 disabled:opacity-50"
        onPress={onUndo}
        disabled={undoing}
        accessibilityRole="button"
        accessibilityState={{ disabled: undoing }}
        testID="food-added-undo"
      >
        <Text className="font-sans-semibold text-[14px] leading-[18px] text-ink-primary">
          {m.food_added_undo()}
        </Text>
      </Pressable>
    </View>
  );
