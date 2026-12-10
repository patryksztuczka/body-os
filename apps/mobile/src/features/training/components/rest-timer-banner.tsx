import { useAtomValue } from "@effect/atom-react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useEffectEvent, useRef } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { secondsSince } from "../api/session-clock.atoms.ts";
import { clockText } from "../labels.ts";

const STEP_SECONDS = 15;

const secondsUntil = (endsAt: number) =>
  Math.ceil((endsAt - DateTime.toEpochMillis(DateTime.nowUnsafe())) / 1000);

type RestButtonProps = {
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly onPress: () => void;
  readonly testID: string;
};

const RestButton = ({ label, accessibilityLabel, onPress, testID }: RestButtonProps) => (
  <Pressable
    className="h-11 min-w-11 items-center justify-center rounded-full bg-surface-glass px-3 active:opacity-70"
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    testID={testID}
  >
    <Text className="font-sans-medium text-[14px] leading-5 text-ink-on-haze">{label}</Text>
  </Pressable>
);

type RestTimerBannerProps = {
  readonly endsAt: number;
  readonly onAdjust: (seconds: number) => void;
  readonly onClear: () => void;
};

export const RestTimerBanner = ({ endsAt, onAdjust, onClear }: RestTimerBannerProps) => {
  const haptics = useHaptics();
  const ran = useRef(false);
  const elapsed = useAtomValue(secondsSince(endsAt));
  const left = Math.max(0, -AsyncResult.getOrElse(elapsed, () => -secondsUntil(endsAt)));
  const over = left === 0;

  const end = useEffectEvent(() => {
    if (ran.current) haptics.success();

    onClear();
  });

  useEffect(() => {
    if (over) end();
    else ran.current = true;
  }, [over]);

  const adjust = (seconds: number) => {
    haptics.selection();
    onAdjust(seconds);
  };

  return (
    <Glass radius={20} tone="ink" className="flex-row items-center gap-2 py-2 pr-2 pl-4">
      <View className="flex-1" accessible accessibilityRole="timer" testID="training-rest">
        <Typography variant="caption" className="text-ink-on-haze opacity-90">
          {m.training_rest_banner()}
        </Typography>
        <Typography
          variant="title"
          numeric
          className="text-ink-on-haze"
          testID="training-rest-left"
        >
          {clockText(left)}
        </Typography>
      </View>
      <RestButton
        label={m.training_rest_less()}
        accessibilityLabel={m.training_rest_less_label()}
        onPress={() => adjust(-STEP_SECONDS)}
        testID="training-rest-less"
      />
      <RestButton
        label={m.training_rest_more()}
        accessibilityLabel={m.training_rest_more_label()}
        onPress={() => adjust(STEP_SECONDS)}
        testID="training-rest-more"
      />
      <RestButton
        label={m.training_rest_skip()}
        accessibilityLabel={m.training_rest_skip_label()}
        onPress={() => {
          haptics.selection();
          onClear();
        }}
        testID="training-rest-skip"
      />
    </Glass>
  );
};
