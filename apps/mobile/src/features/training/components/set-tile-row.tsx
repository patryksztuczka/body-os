import { cn } from "@body-os/ui/lib/utils";
import { Option } from "effect";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { decimalText } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Tile } from "../../../shared/ui/tile.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { isLoadText, isRepsText } from "../session-draft.ts";
import type { SetChange, SetFields, SetSuggestion } from "../session-draft.ts";
import { Chip } from "./controls.tsx";
import { RatingGrid } from "./rating-grid.tsx";

const RIR_CHOICES = [0, 0.5, 1, 1.5, 2, 3, 4, 5];

const RIR_COLUMNS = 4;

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

const inputClassName =
  "h-11 rounded-[14px] px-2 text-center font-sans-medium text-[17px] text-ink-primary";

const numberAmongKind = (sets: ReadonlyArray<SetFields>, index: number) =>
  sets.slice(0, index + 1).filter(({ warmUp }) => warmUp === sets[index]?.warmUp).length;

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

const SetNumber = ({ set, number }: { readonly set: SetFields; readonly number: number }) => (
  <Typography variant="label" numeric className="text-[17px] text-tint-primary">
    {set.warmUp ? m.training_set_warm_up_tile() : number}
  </Typography>
);

type Confirmation = {
  readonly done: boolean;
  readonly refused: boolean;
  readonly onPress: () => void;
};

const ConfirmTile = ({
  set,
  number,
  confirmation: { done, onPress },
  accessibilityLabel,
  testID,
}: {
  readonly set: SetFields;
  readonly number: number;
  readonly confirmation: Confirmation;
  readonly accessibilityLabel: string;
  readonly testID: string;
}) => {
  const scale = useConfirmPulse(done);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="checkbox"
      aria-checked={done}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Tile active={done}>
          {done ? (
            <Icon name="check" color={palette.inkOnHaze} />
          ) : (
            <SetNumber set={set} number={number} />
          )}
        </Tile>
      </Animated.View>
    </Pressable>
  );
};

const fieldSurface = (text: string, valid: boolean) => {
  if (valid) return "bg-surface-quiet";

  return text.trim() === "" ? "bg-status-watch-bg" : "bg-status-alert-bg";
};

export const SetColumns = () => (
  <View className="flex-row items-center gap-2">
    <Typography variant="caption" className="w-12 text-center">
      {m.training_column_set()}
    </Typography>
    <Typography variant="caption" className="flex-1 text-center">
      {m.training_column_load()}
    </Typography>
    <View className="w-2" />
    <Typography variant="caption" className="flex-1 text-center">
      {m.training_column_reps()}
    </Typography>
    <View className="w-12" />
  </View>
);

type SetTileRowProps = {
  readonly sets: ReadonlyArray<SetFields>;
  readonly index: number;
  readonly set: SetFields;
  readonly exerciseName: string;
  readonly suggestion?: Option.Option<SetSuggestion>;
  readonly confirmation?: Confirmation;
  readonly onChange: (change: SetChange) => void;
  readonly onRemove: () => void;
  readonly testID: string;
};

export const SetTileRow = ({
  sets,
  index,
  set,
  exerciseName,
  suggestion = Option.none(),
  confirmation,
  onChange,
  onRemove,
  testID,
}: SetTileRowProps) => {
  const haptics = useHaptics();
  const [open, setOpen] = useState(false);
  const number = numberAmongKind(sets, index);

  const labels = {
    set: set.warmUp ? m.training_set_warm_up_number({ count: number }) : String(number),
    exercise: exerciseName,
  };

  const surfaceOf = (text: string, valid: boolean) =>
    confirmation === undefined ? fieldSurface(text, valid) : "bg-surface-quiet";

  return (
    <View className="gap-2" testID={testID}>
      <View className="flex-row items-center gap-2">
        {confirmation === undefined ? (
          <View testID={`${testID}-tile`}>
            <Tile>
              <SetNumber set={set} number={number} />
            </Tile>
          </View>
        ) : (
          <ConfirmTile
            set={set}
            number={number}
            confirmation={confirmation}
            accessibilityLabel={m.training_set_confirm_label(labels)}
            testID={`${testID}-tile`}
          />
        )}
        <TextInput
          className={cn(inputClassName, "flex-1", surfaceOf(set.load, isLoadText(set.load)))}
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
          selectTextOnFocus
          accessibilityLabel={m.training_set_load_label(labels)}
          testID={`${testID}-load`}
        />
        <Typography variant="caption" className="w-2 text-center">
          ×
        </Typography>
        <TextInput
          className={cn(inputClassName, "flex-1", surfaceOf(set.reps, isRepsText(set.reps)))}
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
          selectTextOnFocus
          accessibilityLabel={m.training_set_reps_label(labels)}
          testID={`${testID}-reps`}
        />
        <Pressable
          className={cn(
            "h-11 w-12 items-center justify-center rounded-[14px] active:opacity-70",
            open ? "bg-tint-soft" : undefined,
          )}
          onPress={() => {
            haptics.selection();
            setOpen((current) => !current);
          }}
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={m.training_set_options_label(labels)}
          testID={`${testID}-more`}
        >
          <Icon name="more" color={palette.inkSecondary} size={20} />
          {Option.match(set.rir, {
            onNone: () => undefined,
            onSome: (rir) => (
              <Text
                className="-mt-1 font-sans-medium text-[12px] leading-4 text-ink-secondary"
                style={styles.numeric}
                numberOfLines={1}
                testID={`${testID}-rir-value`}
              >
                {m.training_set_rir({ rir: decimalText(rir) })}
              </Text>
            ),
          })}
        </Pressable>
      </View>
      {open ? (
        <View
          className="gap-3 rounded-[20px] border border-surface-divider p-3"
          testID={`${testID}-options`}
        >
          <View className="flex-row flex-wrap items-center gap-2">
            <Chip
              label={m.training_set_warm_up()}
              picked={set.warmUp}
              onPress={() => onChange({ warmUp: !set.warmUp })}
              role="checkbox"
              testID={`${testID}-warm-up`}
            />
            <QuietButton
              label={m.training_set_remove()}
              onPress={onRemove}
              testID={`${testID}-remove`}
            />
          </View>
          <View className="gap-1.5">
            <Typography variant="caption">{m.training_set_rir_title()}</Typography>
            <RatingGrid
              ratings={RIR_CHOICES}
              columns={RIR_COLUMNS}
              picked={set.rir}
              onPick={(rir) => onChange({ rir })}
              title={m.training_set_rir_title()}
              labelOf={(rir) => m.training_set_rir_pick_label({ rir })}
              testID={`${testID}-rir`}
            />
          </View>
        </View>
      ) : undefined}
      {confirmation?.refused === true ? (
        <Typography variant="caption" className="text-status-alert" testID={`${testID}-invalid`}>
          {m.training_set_invalid()}
        </Typography>
      ) : undefined}
    </View>
  );
};
