import type { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { Result } from "effect";
import { useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { BARCODE_LENGTH, barcodeDigits, typedBarcode } from "../barcode.ts";

const styles = StyleSheet.create({
  field: { boxShadow: "0 0 0 1px rgba(27, 34, 54, 0.1)" },
  focused: { boxShadow: "0 0 0 2px #4355c7", backgroundColor: "rgba(67, 85, 199, 0.06)" },
  refused: { boxShadow: "0 0 0 2px #c03a4b" },
  digits: { fontVariant: ["tabular-nums"], letterSpacing: 1.4 },
});

type ManualBarcodeCardProps = {
  readonly searching: boolean;
  readonly autoFocus: boolean;
  readonly onSearch: (barcode: Barcode) => void;
};

export const ManualBarcodeCard = ({ searching, autoFocus, onSearch }: ManualBarcodeCardProps) => {
  const haptics = useHaptics();
  const [digits, setDigits] = useState("");
  const [focused, setFocused] = useState(autoFocus);
  const typed = typedBarcode(digits);

  const wrongCheckDigit =
    digits.length === BARCODE_LENGTH && Result.isFailure(typed) && typed.failure === "checkDigit";

  const search = () => {
    if (Result.isFailure(typed)) {
      haptics.failure();

      return;
    }

    Keyboard.dismiss();
    onSearch(typed.success);
  };

  return (
    <View className="gap-3 rounded-[30px] bg-surface-card p-5" testID="food-scanner-manual">
      <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
        {m.food_scanner_type_code()}
      </Text>
      <View
        className="h-11 flex-row items-center gap-2 rounded-[14px] px-3.5"
        style={wrongCheckDigit ? styles.refused : focused ? styles.focused : styles.field}
      >
        <TextInput
          className="h-11 flex-1 font-sans-medium text-[17px] text-ink-primary"
          style={styles.digits}
          value={digits}
          onChangeText={(text) => setDigits(barcodeDigits(text))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={search}
          keyboardType="number-pad"
          returnKeyType="search"
          maxLength={BARCODE_LENGTH}
          autoFocus={autoFocus}
          accessibilityLabel={m.food_scanner_code()}
          testID="food-scanner-code"
        />
        <Text
          className="font-sans-medium text-[12px] leading-4 text-ink-tertiary"
          testID="food-scanner-code-count"
        >
          {m.food_scanner_code_count({ count: String(digits.length) })}
        </Text>
      </View>
      {wrongCheckDigit ? (
        <Text
          className="font-sans text-[13px] leading-[17px] text-status-alert"
          testID="food-scanner-code-check-digit"
        >
          {m.food_scanner_code_check_digit()}
        </Text>
      ) : undefined}
      <PrimaryButton
        label={searching ? m.food_scanner_searching() : m.food_scanner_search()}
        onPress={search}
        disabled={searching || Result.isFailure(typed)}
        testID="food-scanner-code-search"
      />
    </View>
  );
};
