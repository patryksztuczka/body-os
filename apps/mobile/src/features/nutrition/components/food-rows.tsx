import { cn } from "@body-os/ui/lib/utils";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { formatWhole } from "../../../shared/decimal.ts";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import type { IconName } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { highlighted } from "../food-search-view.ts";
import { VerifiedBadge } from "./verified-badge.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["tabular-nums"] },
  add: { boxShadow: "0 6px 10px -6px rgba(67, 85, 199, 0.9)" },
});

export type RowAction = {
  readonly name: string;
  readonly label: string;
  readonly run: () => void;
};

type FoodRowProps = {
  readonly name: string;
  readonly query: string;
  readonly detail: string;
  readonly kcal: number;
  readonly verified?: boolean | undefined;
  readonly first: boolean;
  readonly onOpen: () => void;
  readonly onQuickAdd: () => void;
  readonly quickAddLabel?: string | undefined;
  readonly onLongPress?: (() => void) | undefined;
  readonly actions?: ReadonlyArray<RowAction> | undefined;
  readonly testID: string;
};

export const FoodRow = ({
  name,
  query,
  detail,
  kcal,
  verified,
  first,
  onOpen,
  onQuickAdd,
  quickAddLabel,
  onLongPress,
  actions = [],
  testID,
}: FoodRowProps) => (
  <View
    className={cn(
      "flex-row items-center gap-3",
      first ? undefined : "border-t border-surface-divider",
    )}
  >
    <Pressable
      className="flex-1 flex-row items-center gap-3 py-3 active:opacity-70"
      onPress={onOpen}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={m.food_entry_open({ name, kcal: formatWhole(kcal) })}
      accessibilityActions={actions.map((action) => ({ name: action.name, label: action.label }))}
      onAccessibilityAction={(event) =>
        actions.find((action) => action.name === event.nativeEvent.actionName)?.run()
      }
      testID={testID}
    >
      <View className="flex-1 gap-0.5">
        <Text
          className="font-sans-semibold text-[15px] leading-5 text-ink-primary"
          numberOfLines={1}
        >
          {highlighted(name, query).map((part, index) => (
            <Text key={`${index}-${part.text}`} className={cn(part.matched && "text-tint-primary")}>
              {part.text}
            </Text>
          ))}
        </Text>
        {verified ? (
          <View className="flex-row items-center gap-1.5">
            <VerifiedBadge testID={`${testID}-verified`} />
            <Text
              className="flex-1 font-sans text-[13px] leading-[17px] text-ink-secondary"
              style={styles.numeric}
              numberOfLines={1}
            >
              {detail}
            </Text>
          </View>
        ) : (
          <Text
            className="font-sans text-[13px] leading-[17px] text-ink-secondary"
            style={styles.numeric}
            numberOfLines={1}
          >
            {detail}
          </Text>
        )}
      </View>
      <Text
        className="w-11 shrink-0 text-right font-sans-medium text-[15px] leading-5 text-ink-primary"
        style={styles.numeric}
      >
        {formatWhole(kcal)}
      </Text>
    </Pressable>
    <Pressable
      className="size-8 shrink-0 items-center justify-center rounded-2xl bg-tint-primary active:opacity-70"
      style={styles.add}
      onPress={onQuickAdd}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={quickAddLabel ?? m.food_add_quick({ name })}
      testID={`${testID}-add`}
    >
      <Icon name="plus" color={palette.inkOnHaze} size={14} />
    </Pressable>
  </View>
);

export const FoodList = ({
  children,
  testID,
}: {
  readonly children: ReactNode;
  readonly testID: string;
}) => (
  <Card className="gap-0 px-5 py-1" testID={testID}>
    {children}
  </Card>
);

export const SectionTitle = ({
  children,
  trailing,
  testID,
}: {
  readonly children: string;
  readonly trailing?: ReactNode;
  readonly testID: string;
}) => (
  <View className="flex-row items-center gap-2 px-5 pt-1" testID={testID}>
    <Text className="font-sans-semibold text-[12px] leading-4 tracking-[0.6px] text-ink-secondary uppercase">
      {children}
    </Text>
    {trailing}
  </View>
);

export const EmptyCard = ({
  icon,
  title,
  body,
  children,
  testID,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly body: string;
  readonly children?: ReactNode;
  readonly testID: string;
}) => (
  <Card className="items-center gap-3 px-6 py-8" testID={testID}>
    <View className="size-11 items-center justify-center rounded-full bg-surface-quiet">
      <Icon name={icon} color={palette.inkPrimary} size={18} />
    </View>
    <Text className="text-center font-serif-medium text-[22px] leading-[28px] text-ink-primary">
      {title}
    </Text>
    <Text className="text-center font-sans text-[14px] leading-5 text-ink-secondary">{body}</Text>
    {children}
  </Card>
);
