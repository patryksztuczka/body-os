import { deleteDrink, setWaterGoal } from "@body-os/client-runtime/context";
import type {
  Drink,
  DrinkDay,
  DrinkKind,
  GlassMl,
  WaterGlasses,
} from "@body-os/domain/context/drink";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomSet } from "@effect/atom-react";
import { Exit, Option } from "effect";
import type { DateTime } from "effect";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { localNow } from "../../../shared/local-now.ts";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import {
  agoText,
  chipLabel,
  DRINK_MOMENTS,
  drinksOf,
  drunkAtOf,
  GLASS_SIZES,
  parseClock,
  stepGlasses,
  timeOf,
} from "../drink-day-view.ts";
import type { DrinkMoment } from "../drink-day-view.ts";
import { drinkFailureReason } from "./drink-failure.ts";

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(14, 19, 48, 0.45)" },
  panel: { boxShadow: "0 -12px 40px -18px rgba(14, 19, 48, 0.5)" },
  list: { boxShadow: "0 0 0 1px rgba(27, 34, 54, 0.06)", maxHeight: 232 },
  primary: {
    boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 10px 18px -8px rgba(67, 85, 199, 0.9)",
  },
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

export type LogDrinkAt = (kind: DrinkKind, drunkAt: DateTime.Zoned) => Promise<string | undefined>;

const sheetCopy: Record<
  DrinkKind,
  {
    readonly title: () => string;
    readonly subtitle: (glassMl: GlassMl) => string;
    readonly more: () => string;
    readonly add: (time: string) => string;
  }
> = {
  coffee: {
    title: m.drinks_sheet_coffee_title,
    subtitle: () => m.drinks_sheet_coffee_subtitle(),
    more: m.drinks_sheet_coffee_more,
    add: (time) => m.drinks_sheet_coffee_add({ time }),
  },
  alcohol: {
    title: m.drinks_sheet_alcohol_title,
    subtitle: () => m.drinks_sheet_alcohol_subtitle(),
    more: m.drinks_sheet_alcohol_more,
    add: (time) => m.drinks_sheet_alcohol_add({ time }),
  },
  water: {
    title: m.drinks_sheet_water_title,
    subtitle: (glassMl) => m.drinks_sheet_water_subtitle({ glassMl }),
    more: m.drinks_sheet_water_more,
    add: (time) => m.drinks_sheet_water_add({ time }),
  },
};

const DrinkRow = ({
  drink,
  now,
  first,
  onDelete,
}: {
  readonly drink: Drink;
  readonly now: DateTime.Zoned;
  readonly first: boolean;
  readonly onDelete: () => void;
}) => (
  <View
    className={cn(
      "flex-row items-center gap-3 py-3",
      first ? undefined : "border-t border-surface-divider",
    )}
    testID={`drinks-sheet-row-${drink.id}`}
  >
    <Text
      className="w-12 font-sans-semibold text-[15px] leading-5 text-ink-primary"
      style={styles.numeric}
    >
      {timeOf(drink.drunkAt)}
    </Text>
    <Text className="flex-1 font-sans text-[14px] leading-[18px] text-ink-secondary">
      {agoText(drink.drunkAt, now)}
    </Text>
    <Pressable
      className="size-7 items-center justify-center rounded-full bg-surface-quiet active:opacity-70"
      onPress={onDelete}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={m.drinks_sheet_delete({ time: timeOf(drink.drunkAt) })}
      testID={`drinks-sheet-delete-${drink.id}`}
    >
      <Icon name="close" color={palette.inkSecondary} size={12} />
    </Pressable>
  </View>
);

const Chip = ({
  label,
  picked,
  onPress,
  testID,
  className,
}: {
  readonly label: string;
  readonly picked: boolean;
  readonly onPress: () => void;
  readonly testID: string;
  readonly className?: string;
}) => (
  <Pressable
    className={cn(
      "h-9 justify-center rounded-full px-3 active:opacity-80",
      picked ? "bg-tint-primary" : "bg-surface-quiet",
      className,
    )}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={{ selected: picked }}
    testID={testID}
  >
    <Text
      className={cn(
        "text-[13px] leading-[17px]",
        picked ? "font-sans-semibold text-ink-on-haze" : "font-sans-medium text-ink-primary",
      )}
      style={styles.numeric}
    >
      {label}
    </Text>
  </Pressable>
);

const WaterGoalSettings = ({ drinkDay }: { readonly drinkDay: DrinkDay }) => {
  const haptics = useHaptics();
  const save = useAtomSet(setWaterGoal, { mode: "promiseExit" });
  const [glasses, setGlasses] = useState<WaterGlasses>(drinkDay.waterGoal.glasses);
  const [glassMl, setGlassMl] = useState<GlassMl>(drinkDay.waterGoal.glassMl);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const change = (next: { readonly glasses: WaterGlasses; readonly glassMl: GlassMl }) => {
    haptics.selection();
    setGlasses(next.glasses);
    setGlassMl(next.glassMl);
    void save(next).then((exit) => {
      if (Exit.isSuccess(exit)) {
        setFailure(undefined);

        return;
      }

      haptics.failure();
      setFailure(drinkFailureReason(exit.cause));
    });
  };

  const step = (by: number) =>
    Option.match(stepGlasses(glasses, by), {
      onNone: () => haptics.failure(),
      onSome: (next) => change({ glasses: next, glassMl }),
    });

  return (
    <View className="gap-2">
      <View className="rounded-[24px] bg-surface-card px-[18px]" style={styles.list}>
        <View className="flex-row items-center gap-3 py-3">
          <Text className="flex-1 font-sans text-[15px] leading-5 text-ink-primary">
            {m.drinks_goal()}
          </Text>
          <View className="flex-row items-center gap-1.5">
            <Pressable
              className="size-8 items-center justify-center rounded-[10px] bg-surface-quiet active:opacity-70 disabled:opacity-40"
              onPress={() => step(-1)}
              disabled={Option.isNone(stepGlasses(glasses, -1))}
              accessibilityRole="button"
              accessibilityLabel={m.drinks_goal_fewer()}
              testID="drinks-goal-fewer"
            >
              <Icon name="minus" color={palette.inkPrimary} size={14} />
            </Pressable>
            <Text
              className="w-[52px] text-center font-sans-semibold text-[15px] leading-5 text-ink-primary"
              style={styles.numeric}
              testID="drinks-goal-glasses"
            >
              {m.drinks_goal_glasses({ glasses })}
            </Text>
            <Pressable
              className="size-8 items-center justify-center rounded-[10px] bg-surface-quiet active:opacity-70 disabled:opacity-40"
              onPress={() => step(1)}
              disabled={Option.isNone(stepGlasses(glasses, 1))}
              accessibilityRole="button"
              accessibilityLabel={m.drinks_goal_more()}
              testID="drinks-goal-more"
            >
              <Icon name="plus" color={palette.inkPrimary} size={14} />
            </Pressable>
          </View>
        </View>
        <View className="gap-2.5 border-t border-surface-divider py-3">
          <Text className="font-sans text-[15px] leading-5 text-ink-primary">
            {m.drinks_glass()}
          </Text>
          <View className="flex-row gap-1">
            {GLASS_SIZES.map((size) => (
              <Chip
                key={size}
                className="flex-1 basis-0 items-center px-0"
                label={m.drinks_glass_ml({ ml: size })}
                picked={size === glassMl}
                onPress={() => change({ glasses, glassMl: size })}
                testID={`drinks-glass-${size}`}
              />
            ))}
          </View>
        </View>
      </View>
      {failure === undefined ? undefined : (
        <Text
          className="font-sans text-[13px] leading-[17px] text-status-alert"
          testID="drinks-goal-failure"
        >
          {m.drinks_failed({ reason: failure })}
        </Text>
      )}
    </View>
  );
};

type DrinkSheetFormProps = {
  readonly kind: DrinkKind;
  readonly drinkDay: DrinkDay;
  readonly onLogAt: LogDrinkAt;
  readonly onClose: () => void;
};

const DrinkSheetForm = ({ kind, drinkDay, onLogAt, onClose }: DrinkSheetFormProps) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const remove = useAtomSet(deleteDrink, { mode: "promiseExit" });
  const [now] = useState(localNow);
  const [moment, setMoment] = useState<DrinkMoment>("now");
  const [clock, setClock] = useState(() => timeOf(now));
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const copy = sheetCopy[kind];
  const drinks = drinksOf(drinkDay.drinks, kind);
  const picked = drunkAtOf(moment, now, parseClock(clock));
  const pickedTime = Option.match(picked, { onNone: () => clock, onSome: timeOf });

  const pick = (next: DrinkMoment) => {
    haptics.selection();
    setMoment(next);
    setInvalid(false);
  };

  const add = () =>
    Option.match(picked, {
      onNone: () => {
        haptics.failure();
        setInvalid(true);
      },
      onSome: (drunkAt) => {
        haptics.selection();
        setBusy(true);
        void onLogAt(kind, drunkAt).then((reason) => {
          setBusy(false);
          setFailure(reason);

          if (reason === undefined) onClose();
        });
      },
    });

  const deleteOne = (drink: Drink) => {
    haptics.selection();
    void remove(drink.id).then((exit) => {
      if (Exit.isSuccess(exit)) {
        setFailure(undefined);

        return;
      }

      haptics.failure();
      setFailure(drinkFailureReason(exit.cause));
    });
  };

  return (
    <View
      className="gap-4 rounded-t-[30px] bg-[#f4f5fb] px-5 pt-2.5"
      style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
      testID="drinks-sheet"
    >
      <View className="h-[5px] w-[38px] self-center rounded-full bg-ink-primary opacity-15" />
      <View className="gap-0.5 px-1">
        <Text
          className="font-serif-medium text-[26px] leading-[30px] tracking-[-0.4px] text-ink-primary"
          accessibilityRole="header"
        >
          {copy.title()}
        </Text>
        <Text className="font-sans text-[13px] leading-[18px] text-ink-secondary">
          {copy.subtitle(drinkDay.waterGoal.glassMl)}
        </Text>
      </View>
      <ScrollView
        className="grow-0 rounded-[24px] bg-surface-card px-[18px] py-1"
        style={styles.list}
        testID="drinks-sheet-list"
      >
        {drinks.length === 0 ? (
          <Text
            className="py-3 font-sans text-[14px] leading-[18px] text-ink-secondary"
            testID="drinks-sheet-empty"
          >
            {m.drinks_sheet_empty()}
          </Text>
        ) : (
          drinks.map((drink, index) => (
            <DrinkRow
              key={drink.id}
              drink={drink}
              now={now}
              first={index === 0}
              onDelete={() => deleteOne(drink)}
            />
          ))
        )}
      </ScrollView>
      <View className="gap-2.5">
        <Text className="px-1 font-sans-medium text-[15px] leading-5 text-ink-primary">
          {copy.more()}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {DRINK_MOMENTS.map((candidate) => (
            <Chip
              key={candidate}
              label={chipLabel(candidate, now)}
              picked={candidate === moment}
              onPress={() => pick(candidate)}
              testID={`drinks-sheet-moment-${candidate}`}
            />
          ))}
        </View>
        {moment === "other" ? (
          <View className="flex-row items-center justify-between rounded-[18px] bg-surface-card px-[18px] py-2.5">
            <Text className="font-sans text-[15px] leading-5 text-ink-primary">
              {m.drinks_clock()}
            </Text>
            <TextInput
              className="h-9 w-[76px] rounded-xl bg-surface-quiet text-center font-sans-semibold text-[15px] text-ink-primary"
              style={styles.numeric}
              value={clock}
              onChangeText={(next) => {
                setClock(next);
                setInvalid(false);
              }}
              keyboardType="numbers-and-punctuation"
              returnKeyType="done"
              onSubmitEditing={add}
              selectTextOnFocus
              autoFocus
              maxLength={5}
              accessibilityLabel={m.drinks_clock()}
              testID="drinks-sheet-clock"
            />
          </View>
        ) : undefined}
        {invalid ? (
          <Text
            className="px-1 font-sans text-[13px] leading-[17px] text-status-alert"
            testID="drinks-sheet-invalid"
          >
            {m.drinks_clock_invalid()}
          </Text>
        ) : undefined}
      </View>
      <Pressable
        className="h-12 items-center justify-center rounded-full bg-tint-primary active:opacity-80 disabled:opacity-50"
        style={styles.primary}
        onPress={add}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        testID="drinks-sheet-add"
      >
        <Text
          className="font-sans-semibold text-[16px] leading-5 text-ink-on-haze"
          style={styles.numeric}
        >
          {copy.add(pickedTime)}
        </Text>
      </Pressable>
      {failure === undefined ? undefined : (
        <Text
          className="px-1 font-sans text-[13px] leading-[17px] text-status-alert"
          testID="drinks-sheet-failure"
        >
          {m.drinks_failed({ reason: failure })}
        </Text>
      )}
      {kind === "water" ? <WaterGoalSettings drinkDay={drinkDay} /> : undefined}
    </View>
  );
};

type DrinkSheetProps = Omit<DrinkSheetFormProps, "kind"> & {
  readonly kind: DrinkKind | undefined;
};

export const DrinkSheet = ({ kind, onClose, ...form }: DrinkSheetProps) => (
  <Modal visible={kind !== undefined} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView className="flex-1 justify-end" behavior="padding">
      <Pressable
        className="absolute inset-0"
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.drinks_sheet_close()}
        testID="drinks-sheet-close"
      />
      {kind === undefined ? undefined : <DrinkSheetForm {...form} kind={kind} onClose={onClose} />}
    </KeyboardAvoidingView>
  </Modal>
);
