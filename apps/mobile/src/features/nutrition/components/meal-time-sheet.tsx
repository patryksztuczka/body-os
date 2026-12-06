import { MEALS } from "@body-os/domain/nutrition/meal";
import type { Meal } from "@body-os/domain/nutrition/meal";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { clockText, parseClock } from "../clock.ts";
import type { Clock } from "../clock.ts";
import { mealName } from "../labels.ts";

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(14, 19, 48, 0.45)" },
  panel: { boxShadow: "0 -12px 40px -18px rgba(14, 19, 48, 0.5)" },
  picked: { boxShadow: "0 2px 8px -3px rgba(28, 42, 110, 0.3)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

export type MealTime = { readonly meal: Meal; readonly clock: Clock };

type MealTimeFormProps = {
  readonly dayLabel: string;
  readonly initial: MealTime;
  readonly picksMeal: boolean;
  readonly busy: boolean;
  readonly failure: string | undefined;
  readonly onDone: (picked: MealTime) => void;
};

const MealTimeForm = ({
  dayLabel,
  initial,
  picksMeal,
  busy,
  failure,
  onDone,
}: MealTimeFormProps) => {
  const insets = useSafeAreaInsets();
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
    <View
      className="gap-4 rounded-t-[30px] bg-surface-card px-5 pt-3"
      style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      testID="food-time-sheet"
    >
      <View className="h-[5px] w-9 self-center rounded-full bg-ink-secondary opacity-30" />
      <Text
        className="font-serif text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
        accessibilityRole="header"
      >
        {m.food_time_title()}
      </Text>
      {picksMeal ? (
        <View
          className="h-11 flex-row rounded-full bg-surface-quiet p-1"
          accessibilityRole="tablist"
        >
          {MEALS.map((candidate) => {
            const active = candidate === meal;

            return (
              <Pressable
                key={candidate}
                className={cn(
                  "flex-1 items-center justify-center rounded-full",
                  active ? "bg-surface-card" : undefined,
                )}
                style={active ? styles.picked : undefined}
                onPress={() => {
                  haptics.selection();
                  setMeal(candidate);
                }}
                accessibilityRole="tab"
                aria-selected={active}
                testID={`food-time-meal-${candidate}`}
              >
                <Text
                  className={cn(
                    "text-[13px] leading-[17px]",
                    active
                      ? "font-sans-semibold text-ink-primary"
                      : "font-sans-medium text-ink-secondary",
                  )}
                  numberOfLines={1}
                >
                  {mealName[candidate]()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : undefined}
      <View className="rounded-[22px] border border-surface-divider px-5">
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
      </View>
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
      <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
        {m.food_time_hint()}
      </Text>
      <PrimaryButton
        label={m.food_time_done()}
        onPress={done}
        disabled={busy}
        testID="food-time-done"
      />
    </View>
  );
};

type MealTimeSheetProps = Omit<MealTimeFormProps, "busy" | "failure"> & {
  readonly open: boolean;
  readonly busy?: boolean;
  readonly failure?: string | undefined;
  readonly onClose: () => void;
};

export const MealTimeSheet = ({
  open,
  busy = false,
  failure,
  onClose,
  ...form
}: MealTimeSheetProps) => (
  <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView className="flex-1 justify-end" behavior="padding">
      <Pressable
        className="absolute inset-0"
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.food_time_close()}
        testID="food-time-close"
      />
      {open ? <MealTimeForm {...form} busy={busy} failure={failure} /> : undefined}
    </KeyboardAvoidingView>
  </Modal>
);
