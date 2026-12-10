import { cn } from "@body-os/ui/lib/utils";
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
    <Text className="font-sans-medium text-center text-[14px] leading-5 text-ink-on-haze">
      {label}
    </Text>
  </Pressable>
);

const quietSurfaces = { quiet: "bg-surface-quiet", card: "bg-surface-card" } as const;

type QuietButtonProps = ButtonProps & { readonly surface?: keyof typeof quietSurfaces };

export const QuietButton = ({
  label,
  onPress,
  testID,
  disabled = false,
  surface = "quiet",
}: QuietButtonProps) => (
  <Pressable
    className={cn(
      "min-h-11 items-center justify-center rounded-full px-5 py-2.5 active:opacity-70 disabled:opacity-50",
      quietSurfaces[surface],
    )}
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    testID={testID}
  >
    <Text className="font-sans-medium text-center text-[14px] leading-5 text-ink-primary">
      {label}
    </Text>
  </Pressable>
);
