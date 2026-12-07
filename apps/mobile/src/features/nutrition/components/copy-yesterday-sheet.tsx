import { foodDay as foodDayAtom } from "@body-os/client-runtime/nutrition";
import type { FoodDayEntry } from "@body-os/domain/nutrition/food-day";
import type { FoodEntryId } from "@body-os/domain/nutrition/food-entry";
import { MEALS } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomValue } from "@effect/atom-react";
import { Array as Arr } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { dayTitle, previousDay } from "../calendar.ts";
import { formatWhole, mealOf } from "../food-day-view.ts";
import type { MealFoodTarget } from "../food-target.ts";
import { copyButtonLabel, copyIntoLabel, mealName } from "../labels.ts";
import { SegmentedTabs } from "./segmented-tabs.tsx";
import type { AddPicked } from "./use-add-picked.ts";

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(14, 19, 48, 0.45)" },
  panel: { boxShadow: "0 -12px 40px -18px rgba(14, 19, 48, 0.5)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const meals = MEALS.map((meal) => ({ key: meal, label: mealName[meal]() }));

const EntryRow = ({
  entry,
  ticked,
  first,
  onToggle,
}: {
  readonly entry: FoodDayEntry;
  readonly ticked: boolean;
  readonly first: boolean;
  readonly onToggle: () => void;
}) => (
  <Pressable
    className={cn(
      "flex-row items-center gap-3 py-3 active:opacity-70",
      first ? undefined : "border-t border-surface-divider",
    )}
    onPress={onToggle}
    accessibilityRole="checkbox"
    accessibilityState={{ checked: ticked }}
    accessibilityLabel={entry.name}
    testID={`food-copy-entry-${entry.id}`}
  >
    <View
      className={cn(
        "size-6 items-center justify-center rounded-md",
        ticked ? "bg-tint-primary" : "border-2 border-surface-divider bg-surface-card",
      )}
    >
      {ticked ? <Icon name="check" color={palette.inkOnHaze} size={14} /> : undefined}
    </View>
    <View className="flex-1 gap-0.5">
      <Text
        className={cn(
          "font-sans-semibold text-[15px] leading-5",
          ticked ? "text-ink-primary" : "text-ink-secondary",
        )}
        numberOfLines={1}
      >
        {entry.name}
      </Text>
      <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary" numberOfLines={1}>
        {entry.amountLabel}
      </Text>
    </View>
    <Text
      className={cn(
        "font-sans-medium text-[15px] leading-5",
        ticked ? "text-ink-primary" : "text-ink-secondary",
      )}
      style={styles.numeric}
    >
      {formatWhole(entry.intake.calories)}
    </Text>
  </Pressable>
);

type CopyFormProps = {
  readonly target: MealFoodTarget;
  readonly picked: AddPicked;
  readonly onClose: () => void;
};

const CopyForm = ({ target, picked, onClose }: CopyFormProps) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const yesterday = previousDay(target.day);
  const result = useAtomValue(foodDayAtom(yesterday));
  const [source, setSource] = useState<Meal>(target.meal);
  const [unticked, setUnticked] = useState<ReadonlyArray<FoodEntryId>>([]);

  const entries = AsyncResult.isSuccess(result)
    ? (mealOf(result.value, source)?.entries ?? [])
    : [];

  const chosen = entries.filter((entry) => !unticked.includes(entry.id));
  const kcal = chosen.reduce((total, entry) => total + entry.intake.calories, 0);

  const toggle = (id: FoodEntryId) => {
    haptics.selection();
    setUnticked((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  };

  const copy = () => {
    if (!Arr.isReadonlyArrayNonEmpty(chosen)) return;

    void picked
      .add(
        Arr.map(chosen, (entry) => ({
          food: entry.food,
          name: entry.name,
          brand: entry.brand,
          amount: entry.amount,
          serving: entry.serving,
          nutritionBasis: entry.nutritionBasis,
          nutritionValues: entry.nutritionValues,
        })),
      )
      .then((added) => {
        if (added) onClose();
      });
  };

  return (
    <View
      className="gap-4 rounded-t-[30px] bg-surface-quiet px-5 pt-3"
      style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      testID="food-copy-sheet"
    >
      <View className="h-[5px] w-9 self-center rounded-full bg-ink-secondary opacity-30" />
      <View className="gap-1">
        <Text
          className="font-serif text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
          accessibilityRole="header"
        >
          {m.food_yesterday_title()}
        </Text>
        <Text
          className="font-sans text-[13px] leading-[17px] text-ink-secondary"
          testID="food-copy-subtitle"
        >
          {copyIntoLabel[target.meal]({
            day: dayTitle(yesterday, dayOf(localNow())),
          })}
        </Text>
      </View>
      <SegmentedTabs
        segments={meals}
        selected={source}
        onSelect={(meal) => {
          setSource(meal);
          setUnticked([]);
        }}
        testID="food-copy-meal"
      />
      <Card className="gap-0 px-5 py-1" testID="food-copy-entries">
        {entries.length === 0 ? (
          <Text
            className="py-3.5 font-sans text-[15px] leading-5 text-ink-secondary"
            testID="food-copy-empty"
          >
            {m.food_yesterday_empty()}
          </Text>
        ) : (
          entries.map((entry, index) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              ticked={!unticked.includes(entry.id)}
              first={index === 0}
              onToggle={() => toggle(entry.id)}
            />
          ))
        )}
      </Card>
      {picked.failure === undefined ? undefined : (
        <Text
          className="font-sans text-[13px] leading-[17px] text-status-alert"
          testID="food-copy-failure"
        >
          {m.food_failed({ reason: picked.failure })}
        </Text>
      )}
      <PrimaryButton
        label={copyButtonLabel(chosen.length, formatWhole(kcal))}
        onPress={copy}
        disabled={chosen.length === 0 || picked.adding}
        testID="food-copy-add"
      />
    </View>
  );
};

export const CopyYesterdaySheet = ({
  open,
  ...form
}: CopyFormProps & { readonly open: boolean }) => (
  <Modal visible={open} transparent animationType="fade" onRequestClose={form.onClose}>
    <View className="flex-1 justify-end">
      <Pressable
        className="absolute inset-0"
        style={styles.backdrop}
        onPress={form.onClose}
        accessibilityRole="button"
        accessibilityLabel={m.food_yesterday_close()}
        testID="food-copy-close"
      />
      {open ? <CopyForm {...form} /> : undefined}
    </View>
  </Modal>
);
