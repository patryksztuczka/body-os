import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";

import grain from "../../../assets/haze-grain.png";

const radial = (rgb: string) =>
  `radial-gradient(95% 55% at 100% 22%, rgba(${rgb}, 0.62) 0%, rgba(${rgb}, 0) 100%)`;

const linear = (stops: readonly [string, string, string, string]) =>
  ({
    type: "linear-gradient",
    direction: "to bottom",
    colorStops: [
      { color: stops[0], positions: ["0%"] },
      { color: stops[1], positions: ["36%"] },
      { color: stops[2], positions: ["68%"] },
      { color: stops[3], positions: ["100%"] },
    ],
  }) as const;

const styles = StyleSheet.create({
  dawn: {
    backgroundColor: "#4964a7",
    backgroundImage: [linear(["#4964a7", "#8598d9", "#c3bae9", "#3d549d"])],
  },
  dawnBlush: { backgroundImage: radial("246, 204, 230") },
  mist: {
    backgroundColor: "#536db1",
    backgroundImage: [linear(["#536db1", "#8599d1", "#c5c8eb", "#667dc2"])],
  },
  mistBlush: { backgroundImage: radial("223, 191, 229") },
  dusk: {
    backgroundColor: "#4b54a5",
    backgroundImage: [linear(["#4b54a5", "#7f78cf", "#b7a8e6", "#6671bf"])],
  },
  duskBlush: { backgroundImage: radial("246, 190, 221") },
  glow: {
    backgroundColor: "#5262ae",
    backgroundImage: [linear(["#5262ae", "#9a8fd4", "#e9c6d8", "#5d69b8"])],
  },
  glowBlush: {
    backgroundImage:
      "radial-gradient(80% 30% at 85% 58%, rgba(255, 214, 186, 0.82) 0%, rgba(255, 214, 186, 0) 100%)",
  },
  vignette: {
    pointerEvents: "none",
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [
          { color: "rgba(22, 30, 76, 0.34)", positions: ["0%"] },
          { color: "rgba(22, 30, 76, 0)", positions: ["34%"] },
        ],
      },
    ],
  },
  layer: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  grain: { ...StyleSheet.absoluteFill, width: "100%", height: "100%", opacity: 0.05 },
});

const hazes = {
  dawn: { base: styles.dawn, blush: styles.dawnBlush },
  mist: { base: styles.mist, blush: styles.mistBlush },
  dusk: { base: styles.dusk, blush: styles.duskBlush },
  glow: { base: styles.glow, blush: styles.glowBlush },
} as const;

export type HazeVariant = keyof typeof hazes;

const SHIFT_DURATION_MS = 1600;

const CROSSFADE_DURATION_MS = 240;

const HazeCrossfadeLayer = ({ variant }: { readonly variant: HazeVariant }) => {
  const [current, setCurrent] = useState(variant);
  const [previous, setPrevious] = useState<HazeVariant | undefined>(undefined);
  const [opacity] = useState(() => new Animated.Value(0));

  if (variant !== current) {
    setPrevious(current);
    setCurrent(variant);
  }

  useEffect(() => {
    if (previous === undefined) return undefined;

    opacity.setValue(1);

    const transition = Animated.timing(opacity, {
      toValue: 0,
      duration: CROSSFADE_DURATION_MS,
      useNativeDriver: true,
    });

    transition.start(({ finished }) => {
      if (finished) setPrevious(undefined);
    });

    return () => transition.stop();
  }, [opacity, previous]);

  return previous === undefined ? undefined : (
    <Animated.View style={[styles.layer, { opacity }]}>
      <View style={[styles.layer, hazes[previous].base]} />
      <View style={[styles.layer, hazes[previous].blush]} />
    </Animated.View>
  );
};

const HazeShiftLayer = ({ toward }: { readonly toward: HazeVariant | undefined }) => {
  const [opacity] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(toward);

  if (toward !== undefined && toward !== shown) {
    setShown(toward);
  }

  useEffect(() => {
    const transition = Animated.timing(opacity, {
      toValue: toward === undefined ? 0 : 1,
      duration: SHIFT_DURATION_MS,
      useNativeDriver: true,
    });

    transition.start();

    return () => transition.stop();
  }, [opacity, toward]);

  return shown === undefined ? undefined : (
    <Animated.View
      style={[styles.layer, { opacity }]}
      testID={toward === undefined ? undefined : `haze-shift-${toward}`}
    >
      <View style={[styles.layer, hazes[shown].base]} />
      <View style={[styles.layer, hazes[shown].blush]} />
    </Animated.View>
  );
};

type HazeBackgroundProps = {
  readonly variant: HazeVariant;
  readonly toward?: HazeVariant | undefined;
  readonly children: ReactNode;
};

export const HazeBackground = ({ variant, toward, children }: HazeBackgroundProps) => (
  <View className="flex-1" style={hazes[variant].base} testID={`haze-${variant}`}>
    <View style={[styles.layer, hazes[variant].blush]} />
    <HazeCrossfadeLayer variant={variant} />
    <HazeShiftLayer toward={toward === variant ? undefined : toward} />
    <View style={[styles.layer, styles.vignette]} />
    <Image source={grain} resizeMode="repeat" style={[styles.grain, styles.layer]} />
    {children}
  </View>
);
