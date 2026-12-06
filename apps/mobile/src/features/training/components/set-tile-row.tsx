import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import type { SetChange, SetDraft, SetSuggestion } from "../session-draft.ts";

const RIR_CHOICES = [0, 1, 2, 3, 4, 5] as const;

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const inputClassName =
  "h-11 rounded-[12px] bg-surface-quiet px-2 text-center font-sans-medium text-[17px] text-ink-primary";

type SetTileRowProps = {
  readonly set: SetDraft;
  readonly number: number;
  readonly exerciseName: string;
  readonly suggestion: Option.Option<SetSuggestion>;
  readonly invalid: boolean;
  readonly onConfirm: () => void;
  readonly onChange: (change: SetChange) => void;
  readonly onRemove: () => void;
  readonly testID: string;
};

const useConfirmPulse = (done: boolean) => {
  const [scale] = useState(() => new Animated.Value(1));
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;

      return;
    }

    scale.setValue(0.82);
    Animated.spring(scale, {
      toValue: 1,
      friction: 4,
      tension: 160,
      useNativeDriver: true,
    }).start();
  }, [done, scale]);

  return scale;
};

const RirPill = ({
  rir,
  picked,
  onPick,
  testID,
}: {
  readonly rir: number;
  readonly picked: boolean;
  readonly onPick: () => void;
  readonly testID: string;
}) => (
  <Pressable
    className={cn(
      "h-9 min-w-9 flex-1 items-center justify-center rounded-full active:opacity-80",
      picked ? "bg-tint-primary" : "bg-surface-quiet",
    )}
    onPress={onPick}
    accessibilityRole="radio"
    aria-checked={picked}
    accessibilityLabel={m.training_set_rir_pick_label({ rir })}
    testID={testID}
  >
    <Text
      className={cn(
        "font-sans-medium text-[14px] leading-5",
        picked ? "text-ink-on-haze" : "text-ink-primary",
      )}
      style={styles.numeric}
    >
      {rir}
    </Text>
  </Pressable>
);

export const SetTileRow = ({
  set,
  number,
  exerciseName,
  suggestion,
  invalid,
  onConfirm,
  onChange,
  onRemove,
  testID,
}: SetTileRowProps) => {
  const [open, setOpen] = useState(false);
  const scale = useConfirmPulse(set.done);
  const labels = { set: number, exercise: exerciseName };

  return (
    <View className="gap-2" testID={testID}>
      <View className="flex-row items-center gap-2">
        <Pressable
          onPress={onConfirm}
          hitSlop={4}
          accessibilityRole="checkbox"
          aria-checked={set.done}
          accessibilityLabel={m.training_set_confirm_label(labels)}
          testID={`${testID}-tile`}
        >
          <Animated.View style={{ transform: [{ scale }] }}>
            <Tile active={set.done}>
              {set.done ? (
                <Icon name="check" color={palette.inkOnHaze} />
              ) : (
                <Typography variant="label" numeric className="text-[17px] text-tint-primary">
                  {set.warmUp ? m.training_set_warm_up_tile() : number}
                </Typography>
              )}
            </Tile>
          </Animated.View>
        </Pressable>
        <TextInput
          className={cn(inputClassName, "flex-1")}
          style={styles.numeric}
          value={set.load}
          onChangeText={(load) => onChange({ load })}
          placeholder={Option.match(suggestion, {
            onNone: () => "kg",
            onSome: ({ load }) => decimalText(load),
          })}
          placeholderTextColor={palette.inkSecondary}
          keyboardType="decimal-pad"
          returnKeyType="done"
          accessibilityLabel={m.training_set_load_label(labels)}
          testID={`${testID}-load`}
        />
        <Typography variant="caption">×</Typography>
        <TextInput
          className={cn(inputClassName, "w-16")}
          style={styles.numeric}
          value={set.reps}
          onChangeText={(reps) => onChange({ reps })}
          placeholder={Option.match(suggestion, {
            onNone: () => m.training_column_reps(),
            onSome: ({ reps }) => String(reps),
          })}
          placeholderTextColor={palette.inkSecondary}
          keyboardType="number-pad"
          returnKeyType="done"
          accessibilityLabel={m.training_set_reps_label(labels)}
          testID={`${testID}-reps`}
        />
        <Pressable
          className={cn(
            "h-11 min-w-[68px] items-center justify-center rounded-full px-3 active:opacity-80",
            open ? "bg-tint-soft" : "bg-surface-quiet",
          )}
          onPress={() => setOpen((current) => !current)}
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={m.training_set_rir_label(labels)}
          testID={`${testID}-rir`}
        >
          <Text
            className="font-sans-medium text-[14px] leading-5 text-ink-primary"
            style={styles.numeric}
          >
            {Option.match(set.rir, {
              onNone: () => m.training_set_rir_none(),
              onSome: (rir) => m.training_set_rir({ rir: decimalText(rir) }),
            })}
          </Text>
        </Pressable>
      </View>
      {open ? (
        <View className="gap-2 pl-14" testID={`${testID}-options`}>
          <View className="flex-row gap-1.5" accessibilityRole="radiogroup">
            {RIR_CHOICES.map((rir) => (
              <RirPill
                key={rir}
                rir={rir}
                picked={Option.contains(set.rir, rir)}
                onPick={() =>
                  onChange({
                    rir: Option.contains(set.rir, rir) ? Option.none() : Option.some(rir),
                  })
                }
                testID={`${testID}-rir-${rir}`}
              />
            ))}
          </View>
          <View className="flex-row items-center gap-2">
            <Pressable
              className={cn(
                "min-h-9 items-center justify-center rounded-full px-4 py-2 active:opacity-80",
                set.warmUp ? "bg-tint-primary" : "bg-surface-quiet",
              )}
              onPress={() => onChange({ warmUp: !set.warmUp })}
              accessibilityRole="switch"
              aria-checked={set.warmUp}
              testID={`${testID}-warm-up`}
            >
              <Text
                className={cn(
                  "font-sans-medium text-[14px] leading-5",
                  set.warmUp ? "text-ink-on-haze" : "text-ink-primary",
                )}
              >
                {m.training_set_warm_up()}
              </Text>
            </Pressable>
            <QuietButton
              label={m.training_set_remove()}
              onPress={onRemove}
              testID={`${testID}-remove`}
            />
          </View>
        </View>
      ) : undefined}
      {invalid ? (
        <Typography variant="caption" className="text-status-alert" testID={`${testID}-invalid`}>
          {m.training_set_invalid()}
        </Typography>
      ) : undefined}
    </View>
  );
};
