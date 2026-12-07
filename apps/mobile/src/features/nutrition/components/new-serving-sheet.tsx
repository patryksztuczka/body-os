import { addServing } from "@body-os/client-runtime/nutrition";
import { intakeOf } from "@body-os/domain/nutrition/intake";
import { referenceOf } from "@body-os/domain/nutrition/product";
import type { Product } from "@body-os/domain/nutrition/product";
import {
  AMOUNT_MAX,
  SERVING_NAME_MAX_LENGTH,
  ServingName,
} from "@body-os/domain/nutrition/serving";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema } from "effect";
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
import { parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { formatWhole } from "../food-day-view.ts";
import { failureReason } from "./nutrition-failure.ts";

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(14, 19, 48, 0.45)" },
  panel: { boxShadow: "0 -12px 40px -18px rgba(14, 19, 48, 0.5)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

const decodeName = Schema.decodeUnknownOption(ServingName);

const amountFrom = (text: string) =>
  Option.filter(parseDecimal(text), (amount) => amount > 0 && amount <= AMOUNT_MAX);

type NewServingFormProps = {
  readonly product: Product;
  readonly onSaved: (product: Product, serving: ServingName) => void;
};

const NewServingForm = ({ product, onSaved }: NewServingFormProps) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [name, setName] = useState("");
  const [amountText, setAmountText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [saving, save] = useAtom(addServing, { mode: "promiseExit" });
  const amount = amountFrom(amountText);

  const submit = () => {
    const serving = decodeName(name.trim());

    if (Option.isNone(serving) || Option.isNone(amount)) {
      haptics.failure();
      setInvalid(true);

      return;
    }

    setFailure(undefined);
    void save({
      product: referenceOf(product),
      name: serving.value,
      amount: amount.value,
    }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onSaved(exit.value, serving.value);

        return;
      }

      haptics.failure();
      setFailure(failureReason(exit.cause));
    });
  };

  return (
    <View
      className="gap-4 rounded-t-[30px] bg-surface-quiet px-5 pt-3"
      style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      testID="food-new-serving-sheet"
    >
      <View className="h-[5px] w-9 self-center rounded-full bg-ink-secondary opacity-30" />
      <View className="gap-1">
        <Text
          className="font-serif text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
          accessibilityRole="header"
        >
          {m.food_new_serving_title()}
        </Text>
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">
          {m.food_new_serving_hint()}
        </Text>
      </View>
      <View className="rounded-[22px] bg-surface-card px-5">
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
            <Text className="font-sans-medium text-[15px] leading-5 text-ink-primary">
              {product.nutritionBasis}
            </Text>
          </View>
          {Option.match(amount, {
            onNone: () => undefined,
            onSome: (value) => (
              <Text
                className="font-sans text-[13px] leading-[17px] text-ink-secondary"
                style={styles.numeric}
                testID="food-new-serving-kcal"
              >
                {m.food_new_serving_kcal({
                  kcal: formatWhole(intakeOf(value, product.nutritionValues).calories),
                })}
              </Text>
            ),
          })}
        </View>
      </View>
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
        label={saving.waiting ? m.food_new_serving_saving() : m.food_new_serving_save()}
        onPress={submit}
        disabled={saving.waiting}
        testID="food-new-serving-save"
      />
    </View>
  );
};

type NewServingSheetProps = NewServingFormProps & {
  readonly open: boolean;
  readonly onClose: () => void;
};

export const NewServingSheet = ({ open, onClose, ...form }: NewServingSheetProps) => (
  <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView className="flex-1 justify-end" behavior="padding">
      <Pressable
        className="absolute inset-0"
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.food_add_close()}
        testID="food-new-serving-close"
      />
      {open ? <NewServingForm {...form} /> : undefined}
    </KeyboardAvoidingView>
  </Modal>
);
