import { cn } from "@body-os/ui/lib/utils";
import type { ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

export const READ_DOT = "#8fe3b8";

export const scannerStyles = StyleSheet.create({
  night: {
    backgroundColor: "#0e1020",
    backgroundImage: "radial-gradient(90% 60% at 50% 38%, #3a3550 0%, #0e1020 100%)",
  },
  card: { boxShadow: "0 -10px 40px -10px rgba(0, 0, 0, 0.5)" },
});

export const StateChip = ({
  label,
  live,
  testID,
}: {
  readonly label: string;
  readonly live: boolean;
  readonly testID: string;
}) => (
  <Glass radius={16} tone="ink" className="h-8 flex-row items-center gap-2 px-3.5">
    <View
      className={cn("size-1.5 rounded-full", live ? undefined : "bg-white/40")}
      style={live ? { backgroundColor: READ_DOT } : undefined}
    />
    <Text className="font-sans-medium text-[12px] leading-4 text-ink-on-haze" testID={testID}>
      {label}
    </Text>
  </Glass>
);

export const NoCamera = ({
  access,
  title,
  body,
  testID,
  children,
}: {
  readonly access: "denied" | "unsupported";
  readonly title: string;
  readonly body: string;
  readonly testID: string;
  readonly children: ReactNode;
}) => (
  <View className="gap-4" testID={`${testID}-${access}`}>
    <View className="items-center gap-2 px-3">
      <View className="mb-1.5 size-14 items-center justify-center rounded-full bg-white/12">
        <Icon name="cameraOff" color={palette.inkOnHaze} size={26} />
      </View>
      <Text
        className="text-center font-serif-medium text-[26px] leading-[30px] text-ink-on-haze"
        accessibilityRole="header"
      >
        {title}
      </Text>
      <Text className="text-center font-sans text-[14px] leading-5 text-white/80">{body}</Text>
    </View>
    {access === "denied" ? (
      <Pressable
        className="h-11 items-center justify-center rounded-full bg-white active:opacity-80"
        onPress={() => void Linking.openSettings()}
        accessibilityRole="button"
        testID={`${testID}-open-settings`}
      >
        <Text className="font-sans-semibold text-[15px] leading-5 text-ink-primary">
          {m.food_scanner_open_settings()}
        </Text>
      </Pressable>
    ) : undefined}
    <View className="mt-3">{children}</View>
  </View>
);
