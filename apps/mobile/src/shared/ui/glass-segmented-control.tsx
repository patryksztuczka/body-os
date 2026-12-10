import { cn } from "@body-os/ui/lib/utils";
import { Pressable, Text, View } from "react-native";

import { Glass } from "./glass.tsx";

type Segment<Key extends string> = {
  readonly key: Key;
  readonly label: string;
};

type GlassSegmentedControlProps<Key extends string> = {
  readonly segments: readonly [Segment<Key>, Segment<Key>, ...ReadonlyArray<Segment<Key>>];
  readonly selected: Key;
  readonly onSelect: (key: Key) => void;
  readonly testID: string;
};

export const GlassSegmentedControl = <Key extends string>({
  segments,
  selected,
  onSelect,
  testID,
}: GlassSegmentedControlProps<Key>) => (
  <Glass radius={999}>
    <View className="h-11 flex-row p-1" accessibilityRole="tablist" testID={testID}>
      {segments.map((segment) => {
        const active = segment.key === selected;

        return (
          <Pressable
            key={segment.key}
            className={cn(
              "flex-1 items-center justify-center rounded-full",
              active ? "bg-surface-card" : undefined,
            )}
            onPress={() => onSelect(segment.key)}
            accessibilityRole="tab"
            aria-selected={active}
            testID={`${testID}-${segment.key}`}
          >
            <Text
              className={cn(
                "font-sans-medium text-[14px] leading-5",
                active ? "text-ink-primary" : "text-ink-on-haze",
              )}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  </Glass>
);
