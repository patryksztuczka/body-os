import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Icon } from "./icon.tsx";
import { palette } from "./palette.ts";
import { Typography } from "./typography.tsx";

type SheetHeaderProps = {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly closeTestID: string;
  readonly eyebrow?: ReactNode;
  readonly subtitle?: ReactNode;
};

export const SheetHeader = ({
  title,
  closeLabel,
  onClose,
  closeTestID,
  eyebrow,
  subtitle,
}: SheetHeaderProps) => (
  <View className="gap-3">
    <View className="h-[5px] w-9 self-center rounded-full bg-ink-secondary opacity-30" />
    <View className="flex-row items-center gap-4">
      <View className="flex-1 gap-1">
        {eyebrow}
        <Typography variant="title" accessibilityRole="header">
          {title}
        </Typography>
        {subtitle}
      </View>
      <Pressable
        className="size-11 items-center justify-center rounded-full bg-surface-card active:opacity-70"
        onPress={onClose}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        testID={closeTestID}
      >
        <Icon name="close" color={palette.inkPrimary} size={20} />
      </Pressable>
    </View>
  </View>
);
