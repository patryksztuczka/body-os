import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Glass } from "./glass.tsx";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { palette } from "./palette.ts";

export type IslandTab<Key extends string> = {
  readonly key: Key;
  readonly label: string;
  readonly icon: IconName;
  readonly testID: string;
};

type FloatingIslandTabBarProps<Key extends string> = {
  readonly tabs: ReadonlyArray<IslandTab<Key>>;
  readonly selected: Key;
  readonly onSelect: (key: Key) => void;
};

const TAB_SIZE = 48;

const ICON_SIZE = 22;

const ICON_INSET = (TAB_SIZE - ICON_SIZE) / 2;

const LABEL_GAP = 8;

const LABEL_TRAILING = 16;

const LABEL_INSET = ICON_INSET + ICON_SIZE + LABEL_GAP;

const ESTIMATED_CHARACTER_WIDTH = 8;

const PILL_SPRING = { damping: 20, stiffness: 240, mass: 1 } as const;

const BAR_RADIUS = 32;

const styles = StyleSheet.create({
  bar: { borderRadius: BAR_RADIUS, boxShadow: "0 18px 34px -16px rgba(14, 19, 48, 0.7)" },
  pill: {
    ...StyleSheet.absoluteFill,
    borderRadius: TAB_SIZE / 2,
    backgroundColor: palette.surfaceCard,
    boxShadow: "0 6px 14px -6px rgba(28, 42, 110, 0.4)",
  },
  icon: { position: "absolute", left: ICON_INSET, top: ICON_INSET },
  label: { position: "absolute", left: LABEL_INSET, top: 14 },
  measure: { position: "absolute", opacity: 0, flexDirection: "row", pointerEvents: "none" },
});

type IslandTabButtonProps = {
  readonly label: string;
  readonly icon: IconName;
  readonly testID: string;
  readonly active: boolean;
  readonly labelWidth: number;
  readonly onPress: () => void;
};

const IslandTabButton = ({
  label,
  icon,
  testID,
  active,
  labelWidth,
  onPress,
}: IslandTabButtonProps) => {
  const [progress] = useState(() => new Animated.Value(active ? 1 : 0));
  const [labelShown, setLabelShown] = useState(active);

  if (active && !labelShown) {
    setLabelShown(true);
  }

  useEffect(() => {
    const transition = Animated.spring(progress, {
      toValue: active ? 1 : 0,
      ...PILL_SPRING,
      useNativeDriver: false,
    });

    transition.start(({ finished }) => {
      if (finished && !active) setLabelShown(false);
    });

    return () => transition.stop();
  }, [active, progress]);

  const width = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [TAB_SIZE, LABEL_INSET + labelWidth + LABEL_TRAILING],
  });

  const labelOpacity = progress.interpolate({
    inputRange: [0, 0.6, 1],
    outputRange: [0, 0, 1],
    extrapolate: "clamp",
  });

  const inactiveIconOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={active}
      testID={testID}
    >
      <Animated.View className="h-12 overflow-hidden rounded-full" style={{ width }}>
        <Animated.View style={[styles.pill, { opacity: progress }]} />
        <View style={styles.icon}>
          <Icon name={icon} color={palette.tintPrimary} />
        </View>
        <Animated.View style={[styles.icon, { opacity: inactiveIconOpacity }]}>
          <Icon name={icon} color={palette.inkOnHaze} />
        </Animated.View>
        {labelShown ? (
          <Animated.Text
            className="font-sans-medium text-[14px] leading-5 text-ink-primary"
            style={[styles.label, { opacity: labelOpacity }]}
            numberOfLines={1}
          >
            {label}
          </Animated.Text>
        ) : undefined}
      </Animated.View>
    </Pressable>
  );
};

export const FloatingIslandTabBar = <Key extends string>({
  tabs,
  selected,
  onSelect,
}: FloatingIslandTabBarProps<Key>) => {
  const insets = useSafeAreaInsets();
  const [labelWidths, setLabelWidths] = useState<Readonly<Record<string, number>>>({});

  const measured = (key: Key, width: number) => {
    if (labelWidths[key] !== width) setLabelWidths((widths) => ({ ...widths, [key]: width }));
  };

  return (
    <View
      className="absolute right-5 left-5"
      style={[styles.bar, { bottom: Math.max(insets.bottom, 16) }]}
    >
      <View style={styles.measure} aria-hidden accessibilityElementsHidden>
        {tabs.map((tab) => (
          <Text
            key={tab.key}
            className="font-sans-medium text-[14px] leading-5"
            onLayout={(event) => measured(tab.key, Math.ceil(event.nativeEvent.layout.width))}
          >
            {tab.label}
          </Text>
        ))}
      </View>
      <Glass radius={BAR_RADIUS} tone="ink">
        <View
          className="h-16 flex-row items-center justify-between px-2"
          accessibilityRole="tablist"
        >
          {tabs.map((tab) => (
            <IslandTabButton
              key={tab.key}
              label={tab.label}
              icon={tab.icon}
              testID={tab.testID}
              active={tab.key === selected}
              labelWidth={labelWidths[tab.key] ?? tab.label.length * ESTIMATED_CHARACTER_WIDTH}
              onPress={() => {
                if (tab.key !== selected) onSelect(tab.key);
              }}
            />
          ))}
        </View>
      </Glass>
    </View>
  );
};
