import { cn } from "@body-os/ui/lib/utils";
import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

const tones = {
  light: {
    frame: "border-surface-glass-border",
    fill: "bg-surface-glass",
    blur: "light",
  },
  ink: {
    frame: "border-surface-glass-ink-border",
    fill: "bg-surface-glass-ink",
    blur: "dark",
  },
} as const;

export type GlassTone = keyof typeof tones;

type GlassProps = {
  readonly radius: number;
  readonly tone?: GlassTone;
  readonly className?: string;
  readonly children: ReactNode;
};

export const Glass = ({ radius, tone = "light", className, children }: GlassProps) => (
  <View
    className={cn("overflow-hidden border", tones[tone].frame, className)}
    style={{ borderRadius: radius }}
  >
    <BlurView intensity={28} tint={tones[tone].blur} style={StyleSheet.absoluteFill} />
    <View className={cn("absolute inset-0", tones[tone].fill)} />
    {children}
  </View>
);
