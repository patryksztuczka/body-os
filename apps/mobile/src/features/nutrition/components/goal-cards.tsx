import type { GoalProposal } from "@body-os/domain/diagnostics/energy-balance";
import type { Pace } from "@body-os/domain/nutrition/nutrition-goal";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { PACE_CHOICES, perKilogramText, proposalFor } from "../energy-balance-view.ts";
import { CardSegments } from "./card-segments.tsx";

const styles = StyleSheet.create({
  figure: { fontVariant: ["lining-nums", "tabular-nums"] },
});

export type GoalFiguresValue = {
  readonly calories: number;
  readonly protein: number;
  readonly proteinPerKilogram: number;
};

const GoalFigures = ({ goal }: { readonly goal: GoalFiguresValue }) => (
  <View className="flex-row items-end justify-between gap-3">
    <View className="gap-1">
      <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
        {m.expenditure_goal_per_day()}
      </Text>
      <View className="flex-row items-baseline gap-1.5">
        <Text
          className="font-serif-medium text-[34px] leading-[38px] tracking-[-0.68px] text-ink-primary"
          style={styles.figure}
          testID="food-expenditure-goal-calories"
        >
          {formatWhole(goal.calories)}
        </Text>
        <Text className="font-sans-medium text-[14px] leading-[18px] text-ink-secondary">
          {m.food_kcal()}
        </Text>
      </View>
    </View>
    <View className="items-end gap-1 pb-1">
      <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-secondary">
        {m.expenditure_protein()}
      </Text>
      <Text
        className="font-sans-semibold text-[15px] leading-5 text-ink-primary"
        style={styles.figure}
        testID="food-expenditure-goal-protein"
      >
        {m.expenditure_protein_grams({ grams: formatWhole(goal.protein) })}
        <Text className="font-sans text-ink-secondary">
          {m.expenditure_protein_per_kilogram({
            perKilogram: perKilogramText(goal.proteinPerKilogram),
          })}
        </Text>
      </Text>
    </View>
  </View>
);

const CardHeading = ({ title, note }: { readonly title: string; readonly note: string }) => (
  <View className="flex-row items-baseline justify-between">
    <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">{title}</Text>
    <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">{note}</Text>
  </View>
);

const paceLabel = (pace: Pace): string => {
  switch (pace) {
    case 0:
      return m.expenditure_pace_maintain();
    case -0.25:
      return m.expenditure_pace_quarter();
    case -0.5:
      return m.expenditure_pace_half();
  }
};

const paceTestID = (pace: Pace) => `food-expenditure-pace-${String(Math.abs(pace) * 100)}`;

type PaceGoalCardProps = {
  readonly proposals: ReadonlyArray<GoalProposal>;
  readonly pace: Pace;
  readonly onPace: (pace: Pace) => void;
  readonly saving: boolean;
  readonly onSet: (proposal: GoalProposal) => void;
};

export const PaceGoalCard = ({ proposals, pace, onPace, saving, onSet }: PaceGoalCardProps) => {
  const haptics = useHaptics();
  const proposal = proposalFor(proposals, pace);

  return (
    <Card className="gap-3.5" testID="food-expenditure-pace-card">
      <CardHeading
        title={m.expenditure_pace_title()}
        note={pace === 0 ? m.expenditure_pace_maintenance() : m.expenditure_pace_reduction()}
      />
      <CardSegments
        segments={PACE_CHOICES.map((choice) => ({
          key: choice,
          label: paceLabel(choice),
          testID: paceTestID(choice),
        }))}
        selected={pace}
        onSelect={(choice) => {
          haptics.selection();
          onPace(choice);
        }}
        testID="food-expenditure-pace"
      />
      {proposal === undefined ? undefined : (
        <View className="gap-3.5 border-t border-surface-divider pt-3.5">
          <GoalFigures
            goal={{
              calories: proposal.calories,
              protein: proposal.targets.protein,
              proteinPerKilogram: proposal.proteinPerKilogram,
            }}
          />
          <PrimaryButton
            label={m.expenditure_set_goal()}
            onPress={() => onSet(proposal)}
            disabled={saving}
            testID="food-expenditure-set-goal"
          />
        </View>
      )}
    </Card>
  );
};

type StartingGoalCardProps = {
  readonly goal: GoalFiguresValue | null;
  readonly onChange: () => void;
};

export const StartingGoalCard = ({ goal, onChange }: StartingGoalCardProps) => (
  <Card className="gap-3.5" testID="food-expenditure-starting-card">
    <CardHeading title={m.expenditure_starting_title()} note={m.expenditure_starting_note()} />
    <View className="gap-3.5 border-t border-surface-divider pt-3.5">
      {goal === null ? (
        <Text
          className="font-sans text-[14px] leading-5 text-ink-secondary"
          testID="food-expenditure-no-weight"
        >
          {m.expenditure_no_weight()}
        </Text>
      ) : (
        <GoalFigures goal={goal} />
      )}
      <Pressable
        onPress={onChange}
        hitSlop={4}
        accessibilityRole="button"
        testID="food-expenditure-change-goal"
        className="h-11 items-center justify-center rounded-full bg-tint-soft active:opacity-70"
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-tint-primary">
          {m.expenditure_change_goal()}
        </Text>
      </Pressable>
    </View>
  </Card>
);
