import { Pressable } from "react-native";

import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

type GlassBackButtonProps = {
  readonly icon?: "back" | "down";
  readonly accessibilityLabel: string;
  readonly onPress: () => void;
  readonly testID: string;
};

export const GlassBackButton = ({
  icon = "back",
  accessibilityLabel,
  onPress,
  testID,
}: GlassBackButtonProps) => (
  <Pressable
    onPress={onPress}
    hitSlop={4}
    className="active:opacity-70"
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    testID={testID}
  >
    <Glass radius={22} className="size-11 items-center justify-center">
      <Icon name={icon} color={palette.inkOnHaze} size={18} />
    </Glass>
  </Pressable>
);
