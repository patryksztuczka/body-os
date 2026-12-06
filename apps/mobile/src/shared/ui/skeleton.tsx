import { cn } from "@body-os/ui/lib/utils";
import { useEffect, useState } from "react";
import { Animated } from "react-native";
import type { DimensionValue } from "react-native";

const PULSE_MS = 900;

const tones = {
  card: "bg-surface-skeleton",
  haze: "bg-surface-skeleton-on-haze",
} as const;

type SkeletonProps = {
  readonly height: number;
  readonly width?: DimensionValue;
  readonly radius?: number;
  readonly tone?: keyof typeof tones;
  readonly className?: string;
};

const usePulse = () => {
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.55, duration: PULSE_MS, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: PULSE_MS, useNativeDriver: true }),
      ]),
    );

    pulse.start();

    return () => pulse.stop();
  }, [opacity]);

  return opacity;
};

export const Skeleton = ({
  height,
  width = "100%",
  radius = 8,
  tone = "card",
  className,
}: SkeletonProps) => {
  const opacity = usePulse();

  return (
    <Animated.View
      className={cn(tones[tone], className)}
      style={{ height, width, borderRadius: radius, opacity }}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
};
