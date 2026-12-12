import { MEALS } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { Option } from "effect";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Sheet, SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { clockText, parseClock } from "../clock.ts";
import type { Clock } from "../clock.ts";
import { mealName } from "../labels.ts";
import { SegmentedTabs } from "./segmented-tabs.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
});

const meals = MEALS.map((meal) => ({ key: meal, label: mealName[meal]() }));

export type MealTime = { readonly meal: Meal; readonly clock: Clock };

type MealTimeFormProps = {
  readonly dayLabel: string;
  readonly initial: MealTime;
  readonly picksMeal: boolean;
  readonly busy: boolean;
  readonly failure: string | undefined;
  readonly onDone: (picked: MealTime) => void;
  readonly onClose: () => void;
};

const MealTimeForm = ({
  dayLabel,
  initial,
  picksMeal,
  busy,
  failure,
  onDone,
  onClose,
}: MealTimeFormProps) => {
  const haptics = useHaptics();
  const [meal, setMeal] = useState(initial.meal);
  const [text, setText] = useState(clockText(initial.clock));
  const [invalid, setInvalid] = useState(false);

  const done = () => {
    const clock = parseClock(text);

    if (Option.isNone(clock)) {
      haptics.failure();
      setInvalid(true);

      return;
    }

    onDone({ meal, clock: clock.value });
  };

  return (
    <Sheet
      title={m.food_time_title()}
      closeLabel={m.food_time_close()}
      onClose={onClose}
      closeTestID="food-time-close"
      testID="food-time-sheet"
      footer={
        <>
          {invalid ? (
            <Text
              className="font-sans text-[13px] leading-[17px] text-status-alert"
              testID="food-time-invalid"
            >
              {m.food_time_invalid()}
            </Text>
          ) : undefined}
          {failure === undefined ? undefined : (
            <Text
              className="font-sans text-[13px] leading-[17px] text-status-alert"
              testID="food-time-failure"
            >
              {failure}
            </Text>
          )}
          <PrimaryButton
            label={m.food_time_done()}
            onPress={done}
            disabled={busy}
            testID="food-time-done"
          />
        </>
      }
    >
      {picksMeal ? (
        <SegmentedTabs
          segments={meals}
          selected={meal}
          onSelect={setMeal}
          testID="food-time-meal"
        />
      ) : undefined}
      <Card className="gap-0 px-5 py-1">
        <View className="flex-row items-center justify-between py-3.5">
          <Text className="font-sans text-[15px] leading-5 text-ink-primary">
            {m.food_time_day()}
          </Text>
          <Text
            className="font-sans-semibold text-[15px] leading-5 text-tint-primary"
            testID="food-time-day"
          >
            {dayLabel}
          </Text>
        </View>
        <View className="flex-row items-center justify-between border-t border-surface-divider py-3">
          <Text className="font-sans text-[15px] leading-5 text-ink-primary">
            {m.food_time_clock()}
          </Text>
          <TextInput
            className="h-9 w-[76px] rounded-xl bg-surface-quiet text-center font-sans-semibold text-[15px] text-ink-primary"
            style={styles.numeric}
            value={text}
            onChangeText={(next) => {
              setText(next);
              setInvalid(false);
            }}
            keyboardType="numbers-and-punctuation"
            returnKeyType="done"
            onSubmitEditing={done}
            selectTextOnFocus
            maxLength={5}
            accessibilityLabel={m.food_time_clock()}
            testID="food-time-clock"
          />
        </View>
      </Card>
      <Text className="px-1 font-sans text-[13px] leading-[17px] text-ink-secondary">
        {m.food_time_hint()}
      </Text>
    </Sheet>
  );
};

type MealTimeSheetProps = Omit<MealTimeFormProps, "busy" | "failure"> & {
  readonly open: boolean;
  readonly busy?: boolean;
  readonly failure?: string | undefined;
};

export const MealTimeSheet = ({
  open,
  busy = false,
  failure,
  onClose,
  ...form
}: MealTimeSheetProps) => (
  <SheetModal open={open} onClose={onClose}>
    <MealTimeForm {...form} busy={busy} failure={failure} onClose={onClose} />
  </SheetModal>
);
