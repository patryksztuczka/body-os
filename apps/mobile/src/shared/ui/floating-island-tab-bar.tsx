import { LayoutAnimation, Pressable, Text, View } from "react-native";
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

export const FloatingIslandTabBar = <Key extends string>({
  tabs,
  selected,
  onSelect,
}: FloatingIslandTabBarProps<Key>) => {
  const insets = useSafeAreaInsets();

  const select = (key: Key) => {
    if (key === selected) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onSelect(key);
  };

  return (
    <View
      className="absolute right-5 left-5"
      style={{
        bottom: Math.max(insets.bottom, 16),
        boxShadow: "0 18px 36px -18px rgba(28, 42, 110, 0.55)",
      }}
    >
      <Glass radius={32}>
        <View
          className="h-16 flex-row items-center justify-between px-2"
          accessibilityRole="tablist"
        >
          {tabs.map((tab) => {
            const active = tab.key === selected;

            return (
              <Pressable
                key={tab.key}
                className={
                  active
                    ? "h-12 flex-row items-center gap-2 rounded-full bg-surface-card px-4"
                    : "size-12 items-center justify-center rounded-full"
                }
                onPress={() => select(tab.key)}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                aria-selected={active}
                testID={tab.testID}
              >
                <Icon name={tab.icon} color={active ? palette.tintPrimary : palette.inkOnHaze} />
                {active ? (
                  <Text className="font-sans-medium text-[14px] leading-5 text-ink-primary">
                    {tab.label}
                  </Text>
                ) : undefined}
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
};
