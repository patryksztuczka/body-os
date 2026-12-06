import { Pressable, Text, View } from "react-native";

import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

const FADED_ON_HAZE = "rgba(255, 255, 255, 0.4)";

type GlassCircleButtonProps = {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
  readonly disabled?: boolean;
  readonly filled?: boolean;
};

export const GlassCircleButton = ({
  icon,
  label,
  onPress,
  testID,
  disabled = false,
  filled = false,
}: GlassCircleButtonProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={6}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    testID={testID}
    className="active:opacity-70"
  >
    {disabled ? (
      <View className="size-10 items-center justify-center rounded-full border border-white/20 bg-white/10">
        <Icon name={icon} color={FADED_ON_HAZE} size={16} />
      </View>
    ) : (
      <Glass radius={20} className="size-10 items-center justify-center">
        <Icon
          name={icon}
          color={palette.inkOnHaze}
          size={icon === "star" ? 18 : 16}
          filled={filled}
        />
      </Glass>
    )}
  </Pressable>
);

type GlassButtonProps = {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
  readonly disabled?: boolean;
  readonly icon?: IconName;
};

export const GlassButton = ({
  label,
  onPress,
  testID,
  disabled = false,
  icon,
}: GlassButtonProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={4}
    accessibilityRole="button"
    accessibilityState={{ disabled }}
    testID={testID}
    className="flex-1 active:opacity-70 disabled:opacity-50"
  >
    <Glass radius={22} className="h-11 flex-row items-center justify-center gap-2 px-4">
      {icon === undefined ? undefined : <Icon name={icon} color={palette.inkOnHaze} size={14} />}
      <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">{label}</Text>
    </Glass>
  </Pressable>
);
