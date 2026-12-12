import { intakeOf } from "@body-os/domain/nutrition/intake";
import type { NutritionBasis, NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import {
  AMOUNT_MAX,
  SERVING_NAME_MAX_LENGTH,
  Serving,
  ServingName,
} from "@body-os/domain/nutrition/serving";
import { Option, Schema } from "effect";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Sheet, SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { formatWhole } from "../food-day-view.ts";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
});

const decodeName = Schema.decodeUnknownOption(ServingName);

const amountFrom = (text: string) =>
  Option.filter(parseDecimal(text), (amount) => amount > 0 && amount <= AMOUNT_MAX);

type NewServingFormProps = {
  readonly basis: NutritionBasis;
  readonly values: NutritionValues | undefined;
  readonly onSave: (serving: Serving) => Promise<Option.Option<string>>;
  readonly onClose: () => void;
};

const NewServingForm = ({ basis, values, onSave, onClose }: NewServingFormProps) => {
  const haptics = useHaptics();
  const [name, setName] = useState("");
  const [amountText, setAmountText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const amount = amountFrom(amountText);

  const kcal = Option.flatMap(amount, (value) =>
    values === undefined ? Option.none() : Option.some(intakeOf(value, values).calories),
  );

  const submit = () => {
    const serving = decodeName(name.trim());

    if (Option.isNone(serving) || Option.isNone(amount)) {
      haptics.failure();
      setInvalid(true);

      return;
    }

    setFailure(undefined);
    setSaving(true);
    void onSave(new Serving({ name: serving.value, amount: amount.value })).then((refused) => {
      setSaving(false);

      if (Option.isNone(refused)) {
        haptics.success();

        return;
      }

      haptics.failure();
      setFailure(refused.value);
    });
  };

  return (
    <Sheet
      title={m.food_new_serving_title()}
      subtitle={
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
          {m.food_new_serving_hint()}
        </Text>
      }
      closeLabel={m.food_add_close()}
      onClose={onClose}
      closeTestID="food-new-serving-close"
      testID="food-new-serving-sheet"
      footer={
        <>
          {invalid ? (
            <Text
              className="font-sans text-[13px] leading-[17px] text-status-alert"
              testID="food-new-serving-invalid"
            >
              {m.food_new_serving_invalid()}
            </Text>
          ) : undefined}
          {failure === undefined ? undefined : (
            <Text
              className="font-sans text-[13px] leading-[17px] text-status-alert"
              testID="food-new-serving-failure"
            >
              {m.food_failed({ reason: failure })}
            </Text>
          )}
          <PrimaryButton
            label={saving ? m.food_new_serving_saving() : m.food_new_serving_save()}
            onPress={submit}
            disabled={saving}
            testID="food-new-serving-save"
          />
        </>
      }
    >
      <Card className="gap-0 px-5 py-1">
        <View className="flex-row items-center gap-4 py-3">
          <Text className="w-14 font-sans text-[13px] leading-[17px] text-ink-secondary">
            {m.food_new_serving_name()}
          </Text>
          <TextInput
            className="h-9 flex-1 font-sans-medium text-[15px] text-ink-primary"
            placeholderTextColorClassName="accent-ink-tertiary"
            value={name}
            onChangeText={(next) => {
              setName(next);
              setInvalid(false);
            }}
            placeholder={m.food_new_serving_name_placeholder()}
            accessibilityLabel={m.food_new_serving_name()}
            maxLength={SERVING_NAME_MAX_LENGTH}
            autoFocus
            returnKeyType="next"
            testID="food-new-serving-name"
          />
        </View>
        <View className="flex-row items-center gap-4 border-t border-surface-divider py-3">
          <Text className="w-14 font-sans text-[13px] leading-[17px] text-ink-secondary">
            {m.food_new_serving_amount()}
          </Text>
          <View className="flex-1 flex-row items-center gap-1">
            <TextInput
              className="h-9 min-w-12 font-sans-medium text-[15px] text-ink-primary"
              style={styles.numeric}
              value={amountText}
              onChangeText={(next) => {
                setAmountText(next);
                setInvalid(false);
              }}
              placeholder="15"
              placeholderTextColorClassName="accent-ink-tertiary"
              keyboardType="decimal-pad"
              accessibilityLabel={m.food_new_serving_amount()}
              maxLength={7}
              testID="food-new-serving-amount"
            />
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">{basis}</Text>
          </View>
          {Option.match(kcal, {
            onNone: () => undefined,
            onSome: (calories) => (
              <Text
                className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                style={styles.numeric}
                testID="food-new-serving-kcal"
              >
                {m.food_new_serving_kcal({
                  kcal: formatWhole(calories),
                })}
              </Text>
            ),
          })}
        </View>
      </Card>
    </Sheet>
  );
};

type NewServingSheetProps = NewServingFormProps & {
  readonly open: boolean;
};

export const NewServingSheet = ({ open, ...form }: NewServingSheetProps) => (
  <SheetModal open={open} onClose={form.onClose}>
    <NewServingForm {...form} />
  </SheetModal>
);
