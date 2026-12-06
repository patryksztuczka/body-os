import type { Tag } from "@body-os/domain/context/check-in";
import { cn } from "@body-os/ui/lib/utils";
import { Pressable, Text } from "react-native";

type TagPillProps = {
  readonly tag: Tag;
  readonly picked: boolean;
  readonly onToggle: (tag: Tag) => void;
};

export const TagPill = ({ tag, picked, onToggle }: TagPillProps) => (
  <Pressable
    className={cn(
      "min-h-11 items-center justify-center rounded-full px-4 py-2 active:opacity-80",
      picked ? "bg-tint-primary" : "bg-surface-quiet",
    )}
    onPress={() => onToggle(tag)}
    hitSlop={2}
    accessibilityRole="checkbox"
    aria-checked={picked}
    testID={`check-in-tag-${tag}`}
  >
    <Text
      className={cn(
        "font-sans-medium text-[14px] leading-5",
        picked ? "text-ink-on-haze" : "text-ink-primary",
      )}
    >
      {tag}
    </Text>
  </Pressable>
);
