import { cn } from "@body-os/ui/lib/utils";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useHaptics } from "../../../shared/haptics.tsx";

const styles = StyleSheet.create({
  picked: { boxShadow: "0 2px 6px -2px rgba(28, 42, 110, 0.2)" },
});

type SegmentedTabsProps<Key extends string> = {
  readonly segments: ReadonlyArray<{ readonly key: Key; readonly label: string }>;
  readonly selected: Key;
  readonly onSelect: (key: Key) => void;
  readonly testID: string;
};

export const SegmentedTabs = <Key extends string>({
  segments,
  selected,
  onSelect,
  testID,
}: SegmentedTabsProps<Key>) => {
  const haptics = useHaptics();

  return (
    <View
      className="flex-row rounded-full bg-surface-divider p-1"
      accessibilityRole="tablist"
      testID={testID}
    >
      {segments.map((segment) => {
        const active = segment.key === selected;

        return (
          <Pressable
            key={segment.key}
            className={cn(
              "h-[34px] flex-1 items-center justify-center rounded-full",
              active ? "bg-surface-card" : undefined,
            )}
            style={active ? styles.picked : undefined}
            onPress={() => {
              haptics.selection();
              onSelect(segment.key);
            }}
            accessibilityRole="tab"
            aria-selected={active}
            testID={`${testID}-${segment.key}`}
          >
            <Text
              className={cn(
                "text-[14px] leading-[18px]",
                active
                  ? "font-sans-semibold text-ink-primary"
                  : "font-sans-medium text-ink-secondary",
              )}
              numberOfLines={1}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};
