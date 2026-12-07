import { cn } from "@body-os/ui/lib/utils";
import { Pressable, StyleSheet, Text, View } from "react-native";

const styles = StyleSheet.create({
  picked: { boxShadow: "0 2px 6px -2px rgba(28, 42, 110, 0.2)" },
  numeric: { fontVariant: ["tabular-nums"] },
});

export type CardSegment<Key> = {
  readonly key: Key;
  readonly label: string;
  readonly testID: string;
};

type CardSegmentsProps<Key> = {
  readonly segments: ReadonlyArray<CardSegment<Key>>;
  readonly selected: Key;
  readonly onSelect: (key: Key) => void;
  readonly testID: string;
};

export const CardSegments = <Key,>({
  segments,
  selected,
  onSelect,
  testID,
}: CardSegmentsProps<Key>) => (
  <View
    className="flex-row rounded-full bg-surface-quiet p-1"
    accessibilityRole="tablist"
    testID={testID}
  >
    {segments.map((segment) => {
      const active = segment.key === selected;

      return (
        <Pressable
          key={segment.testID}
          className={cn(
            "h-9 flex-1 items-center justify-center rounded-full",
            active ? "bg-surface-card" : undefined,
          )}
          style={active ? styles.picked : undefined}
          onPress={() => onSelect(segment.key)}
          accessibilityRole="tab"
          aria-selected={active}
          testID={segment.testID}
        >
          <Text
            className={cn(
              "text-[14px] leading-[18px]",
              active
                ? "font-sans-semibold text-ink-primary"
                : "font-sans-medium text-ink-secondary",
            )}
            style={styles.numeric}
            numberOfLines={1}
          >
            {segment.label}
          </Text>
        </Pressable>
      );
    })}
  </View>
);
