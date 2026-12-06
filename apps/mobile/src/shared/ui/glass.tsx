import { cn } from "@body-os/ui/lib/utils";
import { BlurView } from "expo-blur";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

type GlassProps = {
  readonly radius: number;
  readonly className?: string;
  readonly children: ReactNode;
};

export const Glass = ({ radius, className, children }: GlassProps) => (
  <View
    className={cn("overflow-hidden border border-surface-glass-border", className)}
    style={{ borderRadius: radius }}
  >
    <BlurView intensity={28} tint="light" style={StyleSheet.absoluteFill} />
    <View className="absolute inset-0 bg-surface-glass" />
    {children}
  </View>
);
