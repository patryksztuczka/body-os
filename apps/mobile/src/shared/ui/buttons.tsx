import { Pressable, StyleSheet, Text } from "react-native";

const styles = StyleSheet.create({
  primary: { boxShadow: "0 8px 14px -8px rgba(67, 85, 199, 0.9)" },
});

type ButtonProps = {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
  readonly disabled?: boolean;
};

export const PrimaryButton = ({ label, onPress, testID, disabled = false }: ButtonProps) => (
  <Pressable
    className="min-h-9 items-center justify-center rounded-full bg-tint-primary px-4 py-2 active:opacity-80 disabled:opacity-50"
    style={styles.primary}
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">{label}</Text>
  </Pressable>
);

export const QuietButton = ({ label, onPress, testID, disabled = false }: ButtonProps) => (
  <Pressable
    className="min-h-9 items-center justify-center rounded-full bg-surface-quiet px-4 py-2 active:opacity-70 disabled:opacity-50"
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Text className="font-sans-medium text-[14px] leading-5 text-ink-primary">{label}</Text>
  </Pressable>
);
