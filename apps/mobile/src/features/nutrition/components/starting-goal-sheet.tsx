import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import {
  perKilogramText,
  PROTEIN_CHOICES,
  proteinGrams,
  stepCalories,
} from "../energy-balance-view.ts";
import { formatTenths, formatWhole } from "../food-day-view.ts";
import { CardSegments } from "./card-segments.tsx";

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(20, 26, 74, 0.4)" },
  panel: { boxShadow: "0 -12px 40px -18px rgba(14, 19, 48, 0.5)" },
  card: {
    boxShadow: "0 22px 40px -22px rgba(28, 42, 110, 0.3), 0 0 0 1px rgba(27, 34, 54, 0.04)",
  },
  stepper: {
    boxShadow: "inset 0 -3px 0 rgba(67, 85, 199, 0.09), 0 0 0 1px rgba(27, 34, 54, 0.06)",
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "#ffffff", positions: ["0%"] },
          { color: "#eff1fa", positions: ["100%"] },
        ],
      },
    ],
  },
  figure: { fontVariant: ["lining-nums", "tabular-nums"] },
});

export type StartingGoalChoice = {
  readonly calories: number;
  readonly proteinPerKilogram: number;
};

export type StartingGoalSuggestion = {
  readonly calories: number;
  readonly referenceWeight: number;
};

const Stepper = ({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly testID: string;
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
    className="size-11 items-center justify-center rounded-[14px] active:opacity-70 disabled:opacity-40"
    style={styles.stepper}
  >
    <Icon name={icon} color={palette.inkPrimary} size={18} />
  </Pressable>
);

type StartingGoalFormProps = {
  readonly initial: StartingGoalChoice;
  readonly referenceWeight: number | null;
  readonly suggestion: StartingGoalSuggestion | null;
  readonly saving: boolean;
  readonly failure: string | undefined;
  readonly onClose: () => void;
  readonly onSave: (choice: StartingGoalChoice) => void;
};

const StartingGoalForm = ({
  initial,
  referenceWeight,
  suggestion,
  saving,
  failure,
  onClose,
  onSave,
}: StartingGoalFormProps) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [calories, setCalories] = useState(() => stepCalories(initial.calories, 0));
  const [proteinPerKilogram, setProteinPerKilogram] = useState(initial.proteinPerKilogram);

  const step = (steps: number) => {
    haptics.selection();
    setCalories((current) => stepCalories(current, steps));
  };

  return (
    <View
      className="gap-4 rounded-t-[30px] bg-[#f4f5fb] px-5 pt-2.5"
      style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      testID="food-starting-goal-sheet"
    >
      <View className="h-[5px] w-9.5 self-center rounded-[3px] bg-ink-primary/15" />
      <View className="flex-row items-center justify-between">
        <View className="gap-0.5">
          <Text
            className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
            accessibilityRole="header"
          >
            {m.starting_goal_title()}
          </Text>
          <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
            {m.starting_goal_subtitle()}
          </Text>
        </View>
        <Pressable
          onPress={onClose}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={m.starting_goal_close()}
          testID="food-starting-goal-close"
          className="size-9 items-center justify-center rounded-full bg-[#e6e8f3] active:opacity-70"
        >
          <Icon name="close" color={palette.inkPrimary} size={14} />
        </Pressable>
      </View>
      <View className="gap-3.5 rounded-[30px] bg-surface-card p-5" style={styles.card}>
        <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
          {m.starting_goal_calories()}
        </Text>
        <View className="flex-row items-center justify-between">
          <Stepper
            icon="minus"
            label={m.starting_goal_less()}
            onPress={() => step(-1)}
            disabled={saving}
            testID="food-starting-goal-less"
          />
          <View className="flex-row items-baseline gap-1.5">
            <Text
              className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.8px] text-ink-primary"
              style={styles.figure}
              testID="food-starting-goal-calories"
            >
              {formatWhole(calories)}
            </Text>
            <Text className="font-sans-medium text-[14px] leading-[18px] text-ink-secondary">
              {m.food_kcal()}
            </Text>
          </View>
          <Stepper
            icon="plus"
            label={m.starting_goal_more()}
            onPress={() => step(1)}
            disabled={saving}
            testID="food-starting-goal-more"
          />
        </View>
        <Text
          className="text-center font-sans text-[13px] leading-[18px] text-ink-secondary"
          style={styles.figure}
          testID="food-starting-goal-hint"
        >
          {suggestion === null
            ? m.starting_goal_hint_no_weight()
            : m.starting_goal_hint({
                weight: formatTenths(suggestion.referenceWeight),
                kcal: formatWhole(suggestion.calories),
              })}
        </Text>
        <View className="h-px bg-surface-divider" />
        <View className="flex-row items-baseline justify-between">
          <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
            {m.starting_goal_protein()}
          </Text>
          {referenceWeight === null ? undefined : (
            <Text
              className="font-sans-semibold text-[15px] leading-5 text-ink-primary"
              style={styles.figure}
              testID="food-starting-goal-protein"
            >
              {m.expenditure_protein_grams({
                grams: formatWhole(proteinGrams(calories, proteinPerKilogram, referenceWeight)),
              })}
            </Text>
          )}
        </View>
        <CardSegments
          segments={PROTEIN_CHOICES.map((choice) => ({
            key: choice,
            label:
              choice === proteinPerKilogram
                ? m.starting_goal_protein_choice({ perKilogram: perKilogramText(choice) })
                : perKilogramText(choice),
            testID: `food-starting-goal-protein-${String(choice * 10)}`,
          }))}
          selected={proteinPerKilogram}
          onSelect={(choice) => {
            haptics.selection();
            setProteinPerKilogram(choice);
          }}
          testID="food-starting-goal-protein-choices"
        />
      </View>
      {referenceWeight === null ? (
        <Text
          className="font-sans text-[13px] leading-[17px] text-ink-secondary"
          testID="food-starting-goal-no-weight"
        >
          {m.expenditure_no_weight()}
        </Text>
      ) : undefined}
      {failure === undefined ? undefined : (
        <Text
          className="font-sans text-[13px] leading-[17px] text-status-alert"
          testID="food-starting-goal-failure"
        >
          {m.expenditure_failed({ reason: failure })}
        </Text>
      )}
      <PrimaryButton
        label={saving ? m.starting_goal_saving() : m.starting_goal_save()}
        onPress={() => onSave({ calories, proteinPerKilogram })}
        disabled={saving || referenceWeight === null}
        testID="food-starting-goal-save"
      />
    </View>
  );
};

type StartingGoalSheetProps = StartingGoalFormProps & { readonly open: boolean };

export const StartingGoalSheet = ({ open, ...form }: StartingGoalSheetProps) => (
  <Modal visible={open} transparent animationType="fade" onRequestClose={form.onClose}>
    <View className="flex-1 justify-end">
      <Pressable
        className="absolute inset-0"
        style={styles.backdrop}
        onPress={form.onClose}
        accessibilityRole="button"
        accessibilityLabel={m.starting_goal_close()}
        testID="food-starting-goal-backdrop"
      />
      {open ? <StartingGoalForm {...form} /> : undefined}
    </View>
  </Modal>
);
