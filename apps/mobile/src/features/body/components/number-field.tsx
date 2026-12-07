import { StyleSheet, TextInput, View } from "react-native";

import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";

const styles = StyleSheet.create({
  input: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type NumberFieldProps = {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly testID: string;
  readonly placeholder?: string | undefined;
  readonly onBlur?: (() => void) | undefined;
};

export const NumberField = ({
  label,
  value,
  onChangeText,
  testID,
  placeholder,
  onBlur,
}: NumberFieldProps) => (
  <View className="flex-1 gap-1">
    <Typography variant="caption">{label}</Typography>
    <TextInput
      className="min-h-11 rounded-[14px] bg-surface-quiet px-3 py-2.5 font-sans text-[16px] text-ink-primary"
      style={styles.input}
      value={value}
      onChangeText={onChangeText}
      onBlur={onBlur}
      placeholder={placeholder}
      placeholderTextColor={palette.inkSecondary}
      keyboardType="decimal-pad"
      returnKeyType="done"
      accessibilityLabel={label}
      testID={testID}
    />
  </View>
);
