import { cn } from "@body-os/ui/lib/utils";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

type AddRowProps = {
  readonly label: string;
  readonly hint?: string | undefined;
  readonly onPress: () => void;
  readonly testID: string;
  readonly className?: string | undefined;
};

export const AddRow = ({ label, hint, onPress, testID, className }: AddRowProps) => (
  <Pressable
    className={cn("flex-row items-center gap-3.5 active:opacity-70", className)}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={hint === undefined ? label : `${label}, ${hint}`}
    testID={testID}
  >
    <View className="w-11 shrink-0 flex-row">
      <View className="size-8 items-center justify-center rounded-2xl bg-tint-soft">
        <Icon name="plus" color={palette.tintPrimary} size={16} />
      </View>
    </View>
    <View className="flex-1 gap-0.5">
      <Text className="font-sans-semibold text-[16px] leading-[21px] text-tint-primary">
        {label}
      </Text>
      {hint === undefined ? undefined : (
        <Text className="font-sans text-[13px] leading-[17px] text-ink-secondary">{hint}</Text>
      )}
    </View>
  </Pressable>
);
