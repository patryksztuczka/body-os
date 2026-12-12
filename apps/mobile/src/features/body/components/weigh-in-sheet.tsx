import { deleteWeighIn, logBodyMeasurement, updateWeighIn } from "@body-os/client-runtime/body";
import type { WeighIn as WeighInRecord } from "@body-os/domain/body/weigh-in";
import { WeighIn, WeightKg } from "@body-os/domain/body/weigh-in";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom } from "@effect/atom-react";
import { Cause, DateTime, Exit, Option, Schema } from "effect";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "../../../paraglide/messages.js";
import { formatDecimal, parseDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { SheetKeyboardAvoidingView } from "../../../shared/ui/sheet-keyboard-avoiding-view.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import {
  formatCapitalizedRelativeDay,
  formatFullDay,
  formatRelativeDay,
  localClockOfUtc,
  localDayAndClockToUtc,
  localDayOfUtc,
  parseClockInput,
  shiftBodyDay,
} from "../body-history.ts";

const isWeightKg = Schema.is(WeightKg);

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type WeighInSheetProps = {
  readonly visible: boolean;
  readonly latest: WeighInRecord | undefined;
  readonly editing?: WeighInRecord | undefined;
  readonly onClose: () => void;
};

const WeighInSheetContent = ({
  latest,
  editing,
  onClose,
}: {
  readonly latest: WeighInRecord | undefined;
  readonly editing: WeighInRecord | undefined;
  readonly onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const [logging, saveMeasurement] = useAtom(logBodyMeasurement, { mode: "promiseExit" });
  const [updating, saveWeighInUpdate] = useAtom(updateWeighIn, { mode: "promiseExit" });
  const [deleting, removeWeighIn] = useAtom(deleteWeighIn, { mode: "promiseExit" });
  const today = dayOf(localNow());

  const [weight, setWeight] = useState(() =>
    editing === undefined ? "" : formatDecimal(editing.weightKg, 1),
  );

  const [focused, setFocused] = useState(false);

  const [pickedDay, setPickedDay] = useState(() =>
    editing === undefined ? today : localDayOfUtc(editing.takenAt),
  );

  const [pickingDay, setPickingDay] = useState(false);

  const [clock, setClock] = useState(() =>
    editing === undefined
      ? localClockOfUtc(DateTime.nowUnsafe())
      : localClockOfUtc(editing.takenAt),
  );

  const [editingClock, setEditingClock] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const saving = logging.waiting || updating.waiting;
  const busy = saving || deleting.waiting;
  const showLatestRow = editing === undefined && latest !== undefined;

  const parsedWeight = Option.filter(parseDecimal(weight), isWeightKg);
  const parsedClock = parseClockInput(clock);

  const handleSave = () => {
    if (Option.isNone(parsedWeight)) {
      setError(m.body_weigh_in_invalid());
      haptics.failure();

      return;
    }

    const time = Option.getOrElse(parsedClock, () => ({ hours: 7, minutes: 0 }));

    setError(undefined);

    const settleSave = <A, E>(exit: Exit.Exit<A, E>) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onClose();

        return;
      }

      haptics.failure();
      setError(m.body_save_failed({ reason: Cause.pretty(exit.cause) }));
    };

    if (editing === undefined) {
      void saveMeasurement({
        weighIns: [
          new WeighIn({
            takenAt: localDayAndClockToUtc(pickedDay, time.hours, time.minutes),
            weightKg: parsedWeight.value,
            source: "manual",
            biaReading: Option.none(),
          }),
        ],
      }).then(settleSave);
    } else {
      void saveWeighInUpdate({
        originalTakenAt: editing.takenAt,
        weighIn: new WeighIn({
          takenAt:
            pickedDay === localDayOfUtc(editing.takenAt) &&
            clock.trim() === localClockOfUtc(editing.takenAt)
              ? editing.takenAt
              : localDayAndClockToUtc(pickedDay, time.hours, time.minutes),
          weightKg: parsedWeight.value,
          source: editing.source,
          biaReading: editing.biaReading,
        }),
      }).then(settleSave);
    }
  };

  const handleDelete = () => {
    if (editing === undefined) return;

    setError(undefined);
    void removeWeighIn({ takenAt: editing.takenAt }).then((exit) => {
      if (Exit.isSuccess(exit)) {
        haptics.success();
        onClose();

        return;
      }

      haptics.failure();
      setError(m.body_delete_failed({ reason: Cause.pretty(exit.cause) }));
      setConfirmingDelete(false);
    });
  };

  return (
    <SheetKeyboardAvoidingView className="flex-1 justify-end bg-[#141A4A66]">
      <Pressable
        className="flex-1"
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={m.body_sheet_close()}
        testID="weigh-in-sheet-backdrop"
      />
      <View
        className="gap-3.5 rounded-t-[30px] bg-[#F4F5FB] px-4 pt-2.5"
        style={{ paddingBottom: Math.max(insets.bottom, 14) }}
        testID="weigh-in-sheet"
      >
        <SheetHeader
          title={
            editing === undefined ? m.body_weight_sheet_title() : m.body_weight_sheet_edit_title()
          }
          closeLabel={m.body_sheet_close()}
          onClose={onClose}
          closeTestID="weigh-in-sheet-close"
        />

        <Card className="gap-0 px-5 pt-5 pb-1.5">
          <View
            className={cn(
              "mb-2 h-[72px] flex-row items-center justify-center gap-1.5 rounded-[20px] bg-surface-quiet px-4",
              focused ? "border-2 border-tint-primary" : "border-2 border-transparent",
            )}
          >
            <TextInput
              value={weight}
              onChangeText={(text) => {
                setWeight(text);

                if (error !== undefined) setError(undefined);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={latest === undefined ? "82,4" : formatDecimal(latest.weightKg, 1)}
              placeholderTextColor={palette.inkSecondary}
              keyboardType="decimal-pad"
              autoFocus={editing === undefined}
              accessibilityLabel={m.body_weigh_in_weight()}
              testID="body-weigh-in-weight"
              className="min-w-[96px] text-center font-serif-medium text-[40px] leading-[44px] text-ink-primary"
              style={styles.numeric}
            />
            <Text className="pt-3 font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
              kg
            </Text>
          </View>

          {showLatestRow ? (
            <View className="h-[52px] flex-row items-center justify-between">
              <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
                {m.body_weight_sheet_last({
                  day: formatRelativeDay(localDayOfUtc(latest.takenAt), today),
                })}
              </Text>
              <Text
                className="font-sans-medium text-[15px] leading-5 text-ink-primary"
                style={styles.numeric}
              >
                {m.body_kg({ value: formatDecimal(latest.weightKg, 1) })}
              </Text>
            </View>
          ) : undefined}

          <View
            className={cn(
              "min-h-[52px] justify-center",
              showLatestRow ? "border-t border-surface-divider" : undefined,
            )}
          >
            <Pressable
              onPress={() => setPickingDay((open) => !open)}
              accessibilityRole="button"
              testID="weigh-in-sheet-day"
              className="h-[52px] flex-row items-center justify-between active:opacity-70"
            >
              <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
                {m.body_sheet_day()}
              </Text>
              <Text className="font-sans-medium text-[15px] leading-5 text-tint-primary">
                {formatCapitalizedRelativeDay(pickedDay, today)}
              </Text>
            </Pressable>
            {pickingDay ? (
              <View className="flex-row items-center justify-between gap-2 pb-3">
                <Pressable
                  onPress={() => setPickedDay((current) => shiftBodyDay(current, -1))}
                  accessibilityRole="button"
                  accessibilityLabel={m.body_sheet_day_previous()}
                  testID="weigh-in-day-prev"
                  className="size-11 items-center justify-center rounded-full bg-surface-quiet active:opacity-70"
                >
                  <Icon name="back" color={palette.inkPrimary} size={16} />
                </Pressable>
                <Text className="font-sans-medium text-[14px] leading-5 text-ink-primary">
                  {formatCapitalizedRelativeDay(pickedDay, today)}
                </Text>
                <Pressable
                  onPress={() =>
                    setPickedDay((current) =>
                      current < today ? shiftBodyDay(current, 1) : current,
                    )
                  }
                  disabled={pickedDay >= today}
                  accessibilityRole="button"
                  accessibilityLabel={m.body_sheet_day_next()}
                  accessibilityState={{ disabled: pickedDay >= today }}
                  testID="weigh-in-day-next"
                  className="size-11 items-center justify-center rounded-full bg-surface-quiet active:opacity-70 disabled:opacity-40"
                >
                  <Icon name="forward" color={palette.inkPrimary} size={16} />
                </Pressable>
              </View>
            ) : undefined}
          </View>

          <View className="min-h-[52px] justify-center border-t border-surface-divider">
            <Pressable
              onPress={() => setEditingClock((open) => !open)}
              accessibilityRole="button"
              testID="weigh-in-sheet-time"
              className="h-[52px] flex-row items-center justify-between active:opacity-70"
            >
              <Text className="font-sans text-[15px] leading-5 text-ink-secondary">
                {m.body_sheet_time()}
              </Text>
              <Text
                className="font-sans-medium text-[15px] leading-5 text-tint-primary"
                style={styles.numeric}
              >
                {clock}
              </Text>
            </Pressable>
            {editingClock ? (
              <View className="pb-3">
                <TextInput
                  value={clock}
                  onChangeText={setClock}
                  placeholder="07:42"
                  placeholderTextColor={palette.inkSecondary}
                  keyboardType="numbers-and-punctuation"
                  accessibilityLabel={m.body_sheet_time()}
                  testID="weigh-in-time-input"
                  className="h-11 rounded-[14px] bg-surface-quiet px-3 font-sans-medium text-[15px] text-ink-primary"
                  style={styles.numeric}
                />
              </View>
            ) : undefined}
          </View>
        </Card>

        {error === undefined ? undefined : (
          <Typography
            variant="caption"
            className="px-1 text-status-alert"
            testID="body-weigh-in-status"
          >
            {error}
          </Typography>
        )}

        {editing !== undefined && confirmingDelete ? (
          <View className="gap-2.5" testID="weigh-in-sheet-delete-confirm-box">
            <Typography variant="body" className="text-center">
              {m.body_weight_sheet_delete_confirm({
                date: formatFullDay(localDayOfUtc(editing.takenAt)),
              })}
            </Typography>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <QuietButton
                  label={m.body_circumferences_sheet_delete_cancel()}
                  surface="card"
                  onPress={() => setConfirmingDelete(false)}
                  disabled={deleting.waiting}
                  testID="weigh-in-sheet-delete-cancel"
                />
              </View>
              <Pressable
                onPress={handleDelete}
                disabled={deleting.waiting}
                accessibilityRole="button"
                accessibilityState={{ disabled: deleting.waiting }}
                testID="weigh-in-sheet-delete-confirm"
                className="h-11 flex-1 items-center justify-center rounded-full bg-status-alert px-5 active:opacity-80 disabled:opacity-40"
              >
                <Text className="font-sans-medium text-[15px] leading-5 text-ink-on-haze">
                  {deleting.waiting ? m.body_deleting() : m.body_circumferences_sheet_delete_yes()}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="gap-1.5">
            <PrimaryButton
              label={
                saving
                  ? m.body_saving()
                  : editing === undefined
                    ? m.body_weight_sheet_save()
                    : m.body_weight_sheet_save_changes()
              }
              onPress={handleSave}
              disabled={busy || weight.trim() === ""}
              testID="weigh-in-sheet-save"
            />
            {editing === undefined ? undefined : (
              <Pressable
                onPress={() => {
                  haptics.selection();
                  setConfirmingDelete(true);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="weigh-in-sheet-delete"
                className="h-11 items-center justify-center rounded-full active:opacity-70"
              >
                <Text className="font-sans-medium text-[15px] leading-5 text-status-alert">
                  {m.body_weight_sheet_delete()}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </SheetKeyboardAvoidingView>
  );
};

export const WeighInSheet = ({ visible, latest, editing, onClose }: WeighInSheetProps) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    {visible ? (
      <WeighInSheetContent
        key={editing === undefined ? "new" : DateTime.formatIso(editing.takenAt)}
        latest={latest}
        editing={editing}
        onClose={onClose}
      />
    ) : undefined}
  </Modal>
);
