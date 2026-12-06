import { Pressable, Text } from "react-native";

type ButtonProps = {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
  readonly disabled?: boolean;
};

export const PrimaryButton = ({ label, onPress, testID, disabled = false }: ButtonProps) => (
  <Pressable
    className="min-h-11 items-center justify-center rounded-full bg-tint-primary px-5 py-2.5 active:opacity-80 disabled:opacity-50"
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
    className="min-h-11 items-center justify-center rounded-full bg-surface-quiet px-5 py-2.5 active:opacity-70 disabled:opacity-50"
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
