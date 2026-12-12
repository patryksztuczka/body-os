import { cn } from "@body-os/ui/lib/utils";
import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

const tones = {
  light: {
    rim: "inset 0 0 0 0.5px rgba(255, 255, 255, 0.36)",
    fill: "bg-surface-glass",
    blur: "light",
    intensity: 28,
  },
  ink: {
    rim: undefined,
    fill: "bg-surface-glass-ink",
    blur: "dark",
    intensity: 48,
  },
} as const;

export type GlassTone = keyof typeof tones;

type GlassProps = {
  readonly radius: number;
  readonly tone?: GlassTone;
  readonly className?: string;
  readonly children: ReactNode;
};

export const Glass = ({ radius, tone = "light", className, children }: GlassProps) => {
  const { rim, fill, blur, intensity } = tones[tone];

  return (
    <View className={cn("overflow-hidden", className)} style={{ borderRadius: radius }}>
      <BlurView intensity={intensity} tint={blur} style={StyleSheet.absoluteFill} />
      <View className={cn("absolute inset-0", fill)} />
      {children}
      {rim === undefined ? undefined : (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: rim }]}
        />
      )}
    </View>
  );
};
