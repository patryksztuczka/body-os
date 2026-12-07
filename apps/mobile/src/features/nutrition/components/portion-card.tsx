import { SERVING_COUNT_MAX } from "@body-os/domain/nutrition/food-entry";
import { intakeOf } from "@body-os/domain/nutrition/intake";
import type { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { AMOUNT_MAX } from "@body-os/domain/nutrition/serving";
import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { HeroCard } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import {
  amountOf,
  canStepDown,
  canStepUp,
  isUnit,
  steppedDown,
  steppedUp,
  withUnit,
} from "../entry-draft.ts";
import type { EntryUnit, Portion } from "../entry-draft.ts";
import { formatTenths, formatWhole } from "../food-day-view.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
  stepper: {
    boxShadow: "inset 0 1px 0 #ffffff, 0 6px 14px -8px rgba(28, 42, 110, 0.45)",
  },
});

const unitLabel = (unit: EntryUnit, basis: NutritionBasis) => {
  if (unit !== null) return `${unit.name} · ${formatTenths(unit.size)} ${basis}`;

  return basis === "ml" ? m.food_unit_ml() : m.food_unit_g();
};

const unitTestID = (testID: string, unit: EntryUnit, index: number) =>
  unit === null ? `${testID}-unit-basis` : `${testID}-unit-serving-${index}`;

const StepButton = ({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  readonly icon: "minus" | "plus";
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled: boolean;
  readonly testID: string;
}) => (
  <Pressable
    className="size-12 items-center justify-center rounded-2xl bg-surface-card active:opacity-70 disabled:opacity-40"
    style={styles.stepper}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Icon name={icon} color={palette.inkPrimary} size={20} />
  </Pressable>
);

const Value = ({
  label,
  children,
  testID,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly testID: string;
}) => (
  <View className="flex-1 basis-0 gap-1" testID={testID}>
    <Text className="font-sans text-[12px] leading-4 text-ink-secondary">{label}</Text>
    {children}
  </View>
);

const isQuantityOf = (unit: EntryUnit) => (value: number) =>
  value > 0 && value <= (unit === null ? AMOUNT_MAX : SERVING_COUNT_MAX);

const AmountField = ({
  quantity,
  unit,
  basis,
  editable,
  onQuantity,
  onTyping,
  testID,
}: {
  readonly quantity: number;
  readonly unit: EntryUnit;
  readonly basis: NutritionBasis;
  readonly editable: boolean;
  readonly onQuantity: (quantity: number) => void;
  readonly onTyping: (typing: boolean) => void;
  readonly testID: string;
}) => {
  const [text, setText] = useState<string | undefined>(undefined);

  return (
    <View
      className={cn(
        "flex-row items-baseline rounded-2xl border-2 px-3",
        text === undefined ? "border-transparent" : "border-tint-primary bg-surface-quiet",
      )}
    >
      <TextInput
        className="min-w-12 font-serif text-[48px] text-ink-primary"
        style={styles.numeric}
        value={text ?? formatTenths(quantity)}
        onFocus={() => {
          setText(formatTenths(quantity));
          onTyping(true);
        }}
        onBlur={() => {
          setText(undefined);
          onTyping(false);
        }}
        onChangeText={(next) => {
          setText(next);

          const typed = Option.filter(parseDecimal(next), isQuantityOf(unit));

          if (Option.isSome(typed)) onQuantity(typed.value);
        }}
        editable={editable}
        keyboardType="decimal-pad"
        selectTextOnFocus
        maxLength={7}
        accessibilityLabel={
          unit === null
            ? m.food_serving_amount({ basis })
            : m.food_serving_count({ name: unit.name.toLocaleLowerCase("pl") })
        }
        testID={testID}
      />
      {unit === null ? (
        <Text className="font-sans text-[15px] leading-5 text-ink-secondary">{basis}</Text>
      ) : undefined}
    </View>
  );
};

type PortionCardProps = {
  readonly basis: NutritionBasis;
  readonly values: NutritionValues;
  readonly draft: Portion;
  readonly units: ReadonlyArray<EntryUnit>;
  readonly caption: string;
  readonly editable: boolean;
  readonly onDraft: (draft: Portion) => void;
  readonly testID: string;
  readonly onNewServing?: (() => void) | undefined;
  readonly onTyping?: ((typing: boolean) => void) | undefined;
  readonly footnote?: string | undefined;
};

export const PortionCard = ({
  basis,
  values,
  draft,
  units,
  caption,
  editable,
  onDraft,
  testID,
  onNewServing,
  onTyping,
  footnote,
}: PortionCardProps) => {
  const haptics = useHaptics();
  const intake = intakeOf(amountOf(draft), values);

  const step = (next: Portion) => {
    haptics.selection();
    onDraft(next);
  };

  return (
    <HeroCard className="gap-4" testID={`${testID}-portion`}>
      <View className="flex-row items-center justify-between">
        <StepButton
          icon="minus"
          label={m.food_entry_less()}
          onPress={() => step(steppedDown(draft))}
          disabled={!editable || !canStepDown(draft)}
          testID={`${testID}-less`}
        />
        <View className="flex-1 items-center">
          <AmountField
            key={draft.unit === null ? "basis" : draft.unit.name}
            quantity={draft.quantity}
            unit={draft.unit}
            basis={basis}
            editable={editable}
            onQuantity={(quantity) => onDraft({ ...draft, quantity })}
            onTyping={onTyping ?? (() => undefined)}
            testID={`${testID}-quantity`}
          />
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            testID={`${testID}-quantity-caption`}
          >
            {caption}
          </Text>
        </View>
        <StepButton
          icon="plus"
          label={m.food_entry_more()}
          onPress={() => step(steppedUp(draft))}
          disabled={!editable || !canStepUp(draft)}
          testID={`${testID}-more`}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        keyboardShouldPersistTaps="handled"
      >
        {units.map((unit, index) => {
          const active = isUnit(draft, unit);

          return (
            <Pressable
              key={unitTestID(testID, unit, index)}
              className={cn(
                "h-9 items-center justify-center rounded-full px-4 active:opacity-70",
                active ? "bg-tint-primary" : "bg-surface-quiet",
              )}
              onPress={() => step(withUnit(draft, unit))}
              disabled={!editable}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: !editable }}
              testID={unitTestID(testID, unit, index)}
            >
              <Text
                className={cn(
                  "font-sans-medium text-[13px] leading-[17px]",
                  active ? "text-ink-on-haze" : "text-ink-primary",
                )}
              >
                {unitLabel(unit, basis)}
              </Text>
            </Pressable>
          );
        })}
        {onNewServing === undefined ? undefined : (
          <Pressable
            className="size-9 items-center justify-center rounded-full border border-dashed border-ink-tertiary active:opacity-70"
            onPress={onNewServing}
            accessibilityRole="button"
            accessibilityLabel={m.food_new_serving_title()}
            testID={`${testID}-unit-new`}
          >
            <Icon name="plus" color={palette.inkSecondary} size={14} />
          </Pressable>
        )}
      </ScrollView>
      <View className="flex-row gap-2 border-t border-surface-divider pt-3">
        <Value label={m.food_entry_calories()} testID={`${testID}-calories`}>
          <Text
            className="font-serif text-[26px] leading-[30px] text-ink-primary"
            style={styles.numeric}
          >
            {formatWhole(intake.calories)}
          </Text>
        </Value>
        <Value label={m.food_protein()} testID={`${testID}-protein`}>
          <Text
            className="pt-2 font-sans-semibold text-[15px] leading-5 text-tint-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.protein)} g`}
          </Text>
        </Value>
        <Value label={m.food_entry_carbohydrates()} testID={`${testID}-carbohydrates`}>
          <Text
            className="pt-2 font-sans-medium text-[15px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.carbohydrates)} g`}
          </Text>
        </Value>
        <Value label={m.food_fat()} testID={`${testID}-fat`}>
          <Text
            className="pt-2 font-sans-medium text-[15px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {`${formatWhole(intake.fat)} g`}
          </Text>
        </Value>
      </View>
      {footnote === undefined ? undefined : (
        <Text
          className="font-sans text-[12px] leading-4 text-ink-tertiary"
          style={styles.numeric}
          testID={`${testID}-per-100`}
        >
          {footnote}
        </Text>
      )}
    </HeroCard>
  );
};
