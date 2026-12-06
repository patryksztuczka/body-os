import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { Animated, PanResponder, Pressable, Text, View } from "react-native";

import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

const REVEALED = -88;

const SWIPE_SLOP = 8;

const SNAP = { damping: 22, stiffness: 260, mass: 1 } as const;

type SwipeToDeleteProps = {
  readonly enabled: boolean;
  readonly deleteLabel: string;
  readonly deleteA11yLabel: string;
  readonly deleteTestID: string;
  readonly onDelete: () => void;
  readonly children: (controls: {
    readonly revealed: boolean;
    readonly hide: () => void;
  }) => ReactNode;
};

export const SwipeToDelete = ({
  enabled,
  deleteLabel,
  deleteA11yLabel,
  deleteTestID,
  onDelete,
  children,
}: SwipeToDeleteProps) => {
  const [offset] = useState(() => new Animated.Value(0));
  const [revealed, setRevealed] = useState(false);

  const responder = useMemo(() => {
    const resting = revealed ? REVEALED : 0;

    const settle = (to: number) => {
      setRevealed(to !== 0);
      Animated.spring(offset, { toValue: to, ...SNAP, useNativeDriver: true }).start();
    };

    return PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        enabled &&
        Math.abs(gesture.dx) > SWIPE_SLOP &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => {
        offset.setValue(Math.min(0, Math.max(REVEALED * 1.4, resting + gesture.dx)));
      },
      onPanResponderRelease: (_event, gesture) => {
        settle(resting + gesture.dx < REVEALED / 2 ? REVEALED : 0);
      },
      onPanResponderTerminate: () => settle(resting),
    });
  }, [enabled, offset, revealed]);

  const hide = () => {
    setRevealed(false);
    Animated.spring(offset, { toValue: 0, ...SNAP, useNativeDriver: true }).start();
  };

  return (
    <View className="overflow-hidden">
      {enabled ? (
        <View
          className="absolute top-0 right-0 bottom-0 justify-center"
          accessibilityElementsHidden={!revealed}
          importantForAccessibility={revealed ? "auto" : "no-hide-descendants"}
        >
          <Pressable
            className="h-[52px] w-[76px] items-center justify-center gap-0.5 rounded-[14px] bg-status-alert active:opacity-80"
            onPress={() => {
              hide();
              onDelete();
            }}
            accessibilityRole="button"
            accessibilityLabel={deleteA11yLabel}
            testID={deleteTestID}
          >
            <Icon name="trash" color={palette.inkOnHaze} size={16} />
            <Text className="font-sans-semibold text-[12px] leading-4 text-ink-on-haze">
              {deleteLabel}
            </Text>
          </Pressable>
        </View>
      ) : undefined}
      <Animated.View
        className="bg-surface-card"
        style={{ transform: [{ translateX: offset }] }}
        {...responder.panHandlers}
      >
        {children({ revealed, hide })}
      </Animated.View>
    </View>
  );
};
